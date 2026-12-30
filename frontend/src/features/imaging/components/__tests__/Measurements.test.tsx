import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { fail, ok, route } from "@/test/api";
import { renderWithProviders, resetStores } from "@/test/utils";
import MeasurementPanel from "../MeasurementPanel";
import { validateOhifMeasurement } from "../ohifMeasurement";

const lesion = {
  id: 5, study_id: 3, person_id: 7, series_id: null, measurement_type: "longest_diameter", measurement_name: "Target lesion 1", value_as_number: 21.456, unit: "mm", body_site: "LYMPH_NODE", laterality: "LEFT",
  algorithm_name: null, confidence: 0.914, source: "clinician", created_by: 1, measured_at: "2026-03-04", is_target_lesion: true, target_lesion_number: 1, created_at: "", updated_at: "",
};

describe("MeasurementPanel", () => {
  let rows: object[];
  beforeEach(() => {
    rows = [lesion];
    route("get", "/api/imaging/studies/3/measurements", () => ok(rows as never));
    route("get", "/api/imaging/studies/3/suggest-template", () => fail(500));
  });
  afterEach(() => resetStores());

  it("withholds measurements and correction actions if a row belongs to another study", async () => {
    rows = [{ ...lesion, study_id: 9 }];
    renderWithProviders(<MeasurementPanel studyId={3} studyDate="2026-01-01" patientLabel="Test patient · MRN SYN-1" example={false} />);
    expect(await screen.findByRole("alert")).toHaveTextContent("Unable to load the measurements.");
    expect(screen.queryByText("Target lesion 1")).toBeNull();
    expect(screen.queryByRole("button", { name: /Remove|Correct/ })).toBeNull();
  });

  it("corrects a value and sends emptied fields as null, so the old ones do not stay", async () => {
    const user = userEvent.setup();
    const puts = route("put", "/api/imaging/measurements/5", () => { rows = [{ ...lesion, value_as_number: 19 }]; return ok(rows[0] as never); });
    renderWithProviders(<MeasurementPanel studyId={3} studyDate="2026-01-01" patientLabel="Test patient · MRN SYN-1" example={false} />);
    const cells = within(await screen.findByRole("region", { name: "Measurements" })).getAllByRole("cell").map((cell) => cell.textContent);
    expect(cells.slice(1, 6)).toEqual(["21.46 mm", "Lymph node, left", "Lesion 1", "Clinician91% confidence", "Mar 4, 2026"]);
    await user.click(screen.getByRole("button", { name: "Edit Target lesion 1" }));
    fireEvent.change(screen.getByLabelText("Value"), { target: { value: "19" } });
    await user.selectOptions(screen.getByLabelText("Side"), "Not stated");
    await user.click(screen.getByLabelText("Target lesion"));
    await user.click(screen.getByRole("button", { name: "Save measurement" }));
    expect(await screen.findByText("19 mm")).toBeInTheDocument();
    expect(puts[0].body).toEqual({ measurement_type: "longest_diameter", measurement_name: "Target lesion 1", value_as_number: 19, unit: "mm", body_site: "LYMPH_NODE", laterality: null, is_target_lesion: false, target_lesion_number: null });
  });

  it("starts from a RECIST template as a numbered target lesion", async () => {
    const user = userEvent.setup();
    const posts = route("post", "/api/imaging/studies/3/measurements", (_, count) => (count === 1 ? fail(422, "The value is too large.") : ok(lesion as never, 201)));
    renderWithProviders(<MeasurementPanel studyId={3} studyDate="2026-01-01" patientLabel="Test patient · MRN SYN-1" example={false} />);
    expect(await screen.findByText("Not available right now")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Solid tumor \(RECIST\)/ }));
    await user.click(screen.getByRole("button", { name: "Target lesion 2 (mm)" }));
    expect(screen.getByLabelText("Target lesion")).toBeChecked();
    fireEvent.change(screen.getByLabelText("Value"), { target: { value: "12.5" } });
    fireEvent.change(screen.getByLabelText("Lesion number"), { target: { value: "2" } });
    await user.selectOptions(screen.getByLabelText("Body site"), "Liver");
    await user.click(screen.getByRole("button", { name: "Save measurement" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("The value is too large.");
    await user.click(screen.getByRole("button", { name: "Save measurement" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(posts[1].body).toEqual({ measurement_type: "longest_diameter", measurement_name: "Target lesion 2", value_as_number: 12.5, unit: "mm", body_site: "LIVER", is_target_lesion: true, target_lesion_number: 2 });
  });

  it("removes a value after a confirmation that names it", async () => {
    const user = userEvent.setup();
    route("delete", "/api/imaging/measurements/5", () => { rows = []; return ok(null); });
    renderWithProviders(<MeasurementPanel studyId={3} studyDate="2026-01-01" patientLabel="Test patient · MRN SYN-1" example={false} />);
    await user.click(await screen.findByRole("button", { name: "Remove Target lesion 1" }));
    expect(screen.getByRole("dialog")).toHaveTextContent("Target lesion 1, 21.46 mm.");
    expect(screen.getByRole("dialog")).toHaveTextContent("Test patient · MRN SYN-1");
    expect(screen.getByRole("dialog")).toHaveTextContent("Study 3 · Jan 1, 2026");
    await user.click(screen.getByRole("button", { name: "Remove measurement" }));
    expect(await screen.findByText("No measurement yet")).toBeInTheDocument();
  });

  it("asks for the chosen volume and reports how many values were added", async () => {
    const user = userEvent.setup();
    const posts = route("post", "/api/imaging/studies/3/ai-extract", (_, count) => (count === 1 ? fail(503) : ok({ extracted: 1, measurement_types: ["organ_volume"] })));
    renderWithProviders(<MeasurementPanel studyId={3} studyDate="2026-01-01" patientLabel="Test patient · MRN SYN-1" example={false} />);
    await user.selectOptions(await screen.findByLabelText("Volume to work out"), "Organ volume");
    await user.click(screen.getByRole("button", { name: "Extract measurements" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Measurement extraction is unavailable. Recorded values are unchanged.");
    await user.click(screen.getByRole("button", { name: "Extract measurements" }));
    expect(await screen.findByText("1 measurement added.")).toBeInTheDocument();
    expect(posts[1].body).toEqual({ measurement_type: "organ_volume" });
  });
});

describe("Measurements drawn in the viewer", () => {
  it("keeps lengths and diameters with their unit and refuses what it cannot name", () => {
    expect(validateOhifMeasurement({ uid: "a", length: 12.345, unit: " MM ", label: " Node " })).toEqual({ ok: true, data: { measurement_type: "longest_diameter", measurement_name: "[OHIF] Node", value_as_number: 12.35, unit: "mm" } });
    expect(validateOhifMeasurement({ uid: "b", longestDiameter: 2.1, unit: "cm", area: 4 })).toMatchObject({ ok: true, data: { measurement_name: "[OHIF] Bidimensional", unit: "cm" } });
    expect(validateOhifMeasurement({ uid: "c", mean: 41.2, unit: "HU" })).toMatchObject({ ok: true, data: { measurement_type: "density_hu", unit: "HU" } });
    for (const refused of [{ length: 5, unit: "px" }, { longestDiameter: -1, unit: "mm" }, { longestDiameter: 5 }, { mean: 5, unit: "GML" }, {}]) {
      expect(validateOhifMeasurement({ uid: "x", ...refused }).ok).toBe(false);
    }
  });
  it("does not store a mean SUV as SUVmax", () => {
    const result = validateOhifMeasurement({ uid: "d", mean: 3.1, max: 9.8, unit: "SUV" });
    expect(result.ok && result.data.measurement_type === "suvmax" ? result.data.value_as_number : 9.8).toBe(9.8);
  });
  it("accepts a negative density", () => {
    expect(validateOhifMeasurement({ uid: "e", mean: -720, unit: "HU" }).ok).toBe(true);
  });
});
