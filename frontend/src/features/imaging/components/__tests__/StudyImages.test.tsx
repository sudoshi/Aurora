import { afterEach, describe, expect, it } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { axe } from "vitest-axe";
import { server } from "@/test/mocks/server";
import { renderWithProviders, resetStores } from "@/test/utils";
import type { ExampleScan, ImagingStudy } from "../../types";
import { StudyImages } from "../StudyImages";

const scan: ExampleScan = {
  study_instance_uid: "1.3.6.1.4.1.9", shows: "Brain MRI of a person with breast cancer", collection: "CMB-BRCA",
  source_url: "https://doi.org/10.7937/example", license: "CC BY 4.0", license_url: "https://creativecommons.org/licenses/by/4.0/",
};
const study = (overrides: Partial<ImagingStudy>) => ({ id: 31, study_instance_uid: "2.25.1", status: "pending", example_scan: null, ...overrides }) as ImagingStudy;
const connect = () => server.use(http.post("/api/imaging/viewer-session", () => new HttpResponse(null, { status: 204 })));

afterEach(() => resetStores());

describe("StudyImages", () => {
  it("opens an example scan by its own identifier, says whose it is not, and credits the source", async () => {
    connect();
    const { container } = renderWithProviders(<StudyImages study={study({ example_scan: scan })} />);

    expect(screen.getByRole("note")).toHaveTextContent(/Example scan from a different person\. Brain MRI of a person with breast cancer\. It does not show this patient's findings/);
    expect(screen.getByRole("link", { name: /CMB-BRCA/ })).toHaveAttribute("href", scan.source_url);
    expect(screen.getByRole("link", { name: "CC BY 4.0" })).toHaveAttribute("href", scan.license_url);
    const frame = await screen.findByTitle("OHIF DICOM Viewer");
    expect(frame).toHaveAttribute("src", "/ohif/viewer?StudyInstanceUIDs=1.3.6.1.4.1.9");
    // Viewer chrome stays outside the neutral diagnostic pixel stage
    expect(screen.getByText("Example scan · Different person")).toBeInTheDocument();
    expect(frame.closest(".viewer-stage")).not.toBeNull();
    expect(frame.closest(".viewer-stage")?.querySelector(".viewer-tools")).toBeNull();
    expect((await axe(container, { iframes: false })).violations).toEqual([]);
  });

  it("never offers to save a measurement drawn on an example scan", async () => {
    connect();
    renderWithProviders(<StudyImages study={study({ example_scan: scan })} />);
    const frame = (await screen.findByTitle("OHIF DICOM Viewer")) as HTMLIFrameElement;
    const post = (data: object) => window.dispatchEvent(new MessageEvent("message", { origin: window.location.origin, source: frame.contentWindow, data }));
    post({ type: "ohif:bridge:ready" });
    post({ type: "ohif:measurement:added", payload: { uid: "m1", type: "Length", value: 12, unit: "mm", label: "" } });

    await waitFor(() => expect(frame).toBeInTheDocument());
    expect(screen.queryByRole("button", { name: /save/i })).not.toBeInTheDocument();
    expect(screen.queryByText("Measurements linked")).not.toBeInTheDocument();
  });

  it("opens stored images without the notice, and says when there are none", async () => {
    connect();
    const { unmount } = renderWithProviders(<StudyImages study={study({ status: "indexed" })} />);
    expect(await screen.findByTitle("OHIF DICOM Viewer")).toHaveAttribute("src", "/ohif/viewer?StudyInstanceUIDs=2.25.1");
    expect(screen.queryByRole("note")).not.toBeInTheDocument();
    unmount();
    renderWithProviders(<StudyImages study={study({})} />);
    expect(screen.getByText(/No images are stored for this study/)).toBeInTheDocument();
  });
});
