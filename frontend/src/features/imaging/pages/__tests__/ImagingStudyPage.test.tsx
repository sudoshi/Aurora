import { afterEach, describe, expect, it, vi } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Route, Routes } from "react-router-dom";
import { axe } from "vitest-axe";
import { fail, ok, paged, rosterPatient, route } from "@/test/api";
import { renderWithProviders, resetStores } from "@/test/utils";
import ImagingStudyPage from "../ImagingStudyPage";

const study = {
  id: 31, patient_id: 7, person_id: 7, study_uid: "1.2.3", study_instance_uid: "1.2.3", modality: "MR", study_date: "2026-05-04", study_description: "Liver protocol", description: "Liver protocol",
  body_part: "ABDOMEN", body_part_examined: "ABDOMEN", accession_number: null, num_series: 2, num_images: 90, num_instances: 90, dicom_endpoint: null, orthanc_study_id: null, wadors_uri: null,
  status: "pending", source_id: null, source_type: "manual", measurement_count: 0, measurements_count: 0, segmentation_count: 3, measurements: [],
  series: [{ id: 1, series_uid: "a", series_instance_uid: "a", series_number: 4, modality: "MR", description: "T2 axial", series_description: "T2 axial", num_instances: 45, num_images: 45, source_id: null, source_type: null }],
  segmentations: [
    { id: 1, segmentation_uid: "s1", algorithm: "nnU-Net", label: "liver_lesion", volume_mm3: "12500.0000", created_at: "2026-05-05T12:00:00Z" },
    { id: 2, segmentation_uid: "s2", algorithm: "Manual contour", label: null, volume_mm3: 500, created_at: null },
    { id: 3, segmentation_uid: "s3", algorithm: null, label: "spleen", volume_mm3: null, created_at: null },
  ],
};

function open(path = "/imaging/studies/31", overrides: object = {}) {
  const loads = route("get", "/api/imaging/studies/31", () => ok({ ...study, ...overrides }));
  route("get", "/api/workspace/patients", () => ok([rosterPatient({ id: 7 }), rosterPatient({ id: 8, first_name: "Otto", last_name: "Brill" })]));
  route("get", "/api/imaging/studies/31/measurements", () => ok([]));
  route("get", "/api/imaging/studies/31/suggest-template", () => ok({ template: "recist", fields: [] }));
  const view = renderWithProviders(<Routes><Route path="/imaging/studies/:id" element={<ImagingStudyPage />} /></Routes>, { initialRoute: path });
  return Object.assign(loads, { container: view.container });
}

afterEach(() => { resetStores(); vi.unstubAllEnvs(); });

describe("ImagingStudyPage", () => {
  it("keeps the selected patient and study next to the measurement action", async () => {
    open("/imaging/studies/31?tab=measurements");
    await userEvent.click(await screen.findByRole("button", { name: "Add measurement" }));
    const dialog = within(await screen.findByRole("dialog", { name: "Add a measurement" }));
    expect(await dialog.findByText("Ashdown, Wren · MRN SYN-7")).toBeInTheDocument();
    expect(dialog.getByText("Study 31 · May 4, 2026")).toBeVisible();
  });

  it("does not present images, measurements or linking controls for an unexpected study", async () => {
    open("/imaging/studies/31", { id: 42 });
    expect(await screen.findByRole("alert")).toHaveTextContent("Unable to open this study");
    expect(screen.queryByText("Liver protocol")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Link to patient" })).not.toBeInTheDocument();
  });

  it("names the study and patient, and offers no viewer when no images are stored", async () => {
    const loads = open("/imaging/studies/31", { accession_number: "ACC-9901" });
    expect(await screen.findByRole("heading", { level: 1, name: "Liver protocol" })).toBeInTheDocument();
    expect(await screen.findByRole("link", { name: "Ashdown, Wren · MRN SYN-7" })).toHaveAttribute("href", "/profiles/7");
    expect(screen.getByText(/^MRI, Abdomen, May 4, 2026/)).toBeInTheDocument();
    expect(screen.getByText(/No images are stored for this study/)).toBeInTheDocument();
    expect(screen.queryByRole("tab", { name: "Images" })).not.toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "Measurements" })).toHaveAttribute("aria-selected", "true");
    // Identification strip surfaces existing DICOM identifiers cleanly
    const ids = within(screen.getByLabelText("Study identifiers"));
    expect(ids.getByText("Not stored")).toBeInTheDocument();
    expect(ids.getByText("ACC-9901")).toBeInTheDocument();
    expect(ids.getByText("1.2.3")).toBeInTheDocument();
    expect((await axe(loads.container)).violations).toEqual([]);
  });

  it("reports volumes in cm³, totals only what was measured, and marks software outlines", async () => {
    open("/imaging/studies/31?tab=segmentations");
    const table = within(await screen.findByRole("region", { name: "Segmentations" }));
    const rows = table.getAllByRole("row").slice(1).map((r) => [...r.children].map((c) => c.textContent));
    expect(rows).toEqual([
      ["Liver lesion", "12.5 cm³", "nnU-Net Software", "May 5, 2026"],
      ["Not named", "0.5 cm³", "Manual contour ", "Undated"],
      ["Spleen", "Not recorded", "Not recorded", "Undated"],
    ]);
    expect(screen.getByText("Total 13 cm³")).toBeInTheDocument();
  });

  it("writes missing metadata as missing", async () => {
    open("/imaging/studies/31?tab=metadata");
    const term = async (label: string) => (await screen.findByText(label, { selector: "dt" })).nextElementSibling?.textContent;
    expect(await term("Modality")).toBe("MRI (MR)");
    expect(await term("Accession number")).toBe("Not recorded");
    expect(await term("Images stored")).toBe("No");
    const series = screen.getByText("T2 axial").closest("tr") as HTMLElement;
    expect([...series.children].map((c) => c.textContent)).toEqual(["4", "T2 axial", "MRI", "45"]);
  });

  it("indexes series, reloads the study, and shows the server's reason when extraction fails", async () => {
    const loads = open();
    route("post", "/api/imaging/studies/31/index-series", () => ok({ indexed: 3, updated: 1, errors: 0, series_total: 4 }));
    route("post", "/api/imaging/studies/31/extract-nlp", (_s, n) => (n === 1 ? fail(422, "This study has no measurements to describe.") : ok({ extracted: 1, mapped: 0, errors: 0 })));
    await userEvent.click(await screen.findByRole("button", { name: "Index series" }));
    expect(await screen.findByText("3 series added, 1 updated.")).toBeInTheDocument();
    await waitFor(() => expect(loads).toHaveLength(2));
    const extract = screen.getByRole("button", { name: "Extract features" });
    await userEvent.click(extract);
    expect(await screen.findByText("This study has no measurements to describe.")).toBeInTheDocument();
    await userEvent.click(extract);
    expect(await screen.findByText(/^1 feature extracted/)).toBeInTheDocument();
  });

  it("turns indexing off in the synthetic beta and says why", async () => {
    vi.stubEnv("VITE_SYNTHETIC_BETA", "true");
    open();
    const button = await screen.findByRole("button", { name: "Index series" });
    expect(button).toBeDisabled();
    expect(button).toHaveAccessibleDescription(/cannot be added from an image archive/);
  });

  it("asks for the features of this study only and marks those that need review", async () => {
    const asked = route("get", "/api/imaging/features", () => paged([
      { id: 1, study_id: 31, source_id: 31, person_id: 7, feature_type: "nlp_finding", algorithm_name: "MedGemma", feature_name: "Lesion size", feature_source_value: null, value_as_number: 12.345, value_as_string: null, value_concept_id: null, unit_source_value: "mm", body_site: "LIVER", confidence: 0.826, requires_review: true, created_at: "" },
      { id: 2, study_id: 31, source_id: 31, person_id: 7, feature_type: "radiomic", algorithm_name: null, feature_name: "Texture", feature_source_value: null, value_as_number: null, value_as_string: null, value_concept_id: 99, unit_source_value: null, body_site: null, confidence: null, created_at: "" },
    ]));
    open();
    await userEvent.click(await screen.findByRole("tab", { name: "Features" }));
    const rows = within(await screen.findByRole("region", { name: "Imaging features" })).getAllByRole("row").slice(1).map((r) => [...r.children].map((c) => c.textContent));
    expect(rows[0]).toEqual(["Lesion size Needs review", "12.35 mm", "Text finding", "Liver", "83%", "MedGemma"]);
    expect(rows[1]).toEqual(["TextureOMOP concept 99", "Not recorded", "Radiomic", "", "Not given", "Not recorded"]);
    expect(asked[0].query).toEqual({ study_id: "31", per_page: "50" });
  });

  it("links the study to the patient chosen", async () => {
    const sent = route("post", "/api/imaging/studies/31/link-person", (_s, n) => (n === 1 ? fail(404, "Patient not found") : ok(study)));
    open();
    await screen.findByRole("link", { name: "Ashdown, Wren · MRN SYN-7" });
    await userEvent.click(screen.getByRole("button", { name: "Link to patient" }));
    const dialog = within(screen.getByRole("dialog", { name: "Link this study to a patient" }));
    expect(dialog.getByText(/^Now linked to Ashdown, Wren · MRN SYN-7\./)).toBeInTheDocument();
    expect(dialog.getByRole("button", { name: "Link" })).toBeDisabled();
    await userEvent.selectOptions(dialog.getByLabelText("Patient"), "8");
    const target = dialog.getByRole("region", { name: "Destination record" });
    expect(target).toHaveTextContent("Otto Brill");
    expect(target).toHaveTextContent("MRN SYN-8");
    expect(dialog.getByText(/replaces the current patient link/)).toBeVisible();
    await userEvent.click(dialog.getByRole("button", { name: "Link" }));
    expect(await dialog.findByRole("alert")).toHaveTextContent("Patient not found");
    await userEvent.click(dialog.getByRole("button", { name: "Link" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(sent[1].body).toEqual({ person_id: 8 });
  });

  it("explains a study that cannot be opened", async () => {
    route("get", "/api/imaging/studies/404", () => fail(404, "Imaging study not found"));
    route("get", "/api/workspace/patients", () => ok([]));
    renderWithProviders(<Routes><Route path="/imaging/studies/:id" element={<ImagingStudyPage />} /></Routes>, { initialRoute: "/imaging/studies/404" });
    expect(await screen.findByRole("alert")).toHaveTextContent("Unable to open this study");
    expect(screen.getByRole("link", { name: "All imaging studies" })).toHaveAttribute("href", "/imaging");
  });
});
