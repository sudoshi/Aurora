import { describe, it, expect, afterEach, vi } from "vitest";
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders, resetStores } from "@/test/utils";
import type { ImagingMeasurement, MeasurementSource } from "../types";
import MeasurementPanel from "./MeasurementPanel";

function mockMeasurement(
  id: number,
  source: MeasurementSource | null,
  name: string,
): ImagingMeasurement {
  return {
    id,
    study_id: 1,
    person_id: 10,
    series_id: null,
    measurement_type: "longest_diameter",
    measurement_name: name,
    value_as_number: 27.4,
    unit: "mm",
    body_site: "Liver",
    laterality: null,
    algorithm_name: source === "computed" ? "aurora-ai-volumetric" : null,
    confidence: null,
    source,
    created_by: null,
    measured_at: "2026-02-02T12:00:00Z",
    is_target_lesion: false,
    target_lesion_number: null,
    created_at: "2026-02-02T12:00:00Z",
    updated_at: "2026-02-02T12:00:00Z",
  };
}

const measurements: ImagingMeasurement[] = [
  mockMeasurement(1, "clinician", "Clinician lesion"),
  mockMeasurement(2, "computed", "AI lesion"),
  mockMeasurement(3, null, "Legacy unattributed lesion"),
];

vi.mock("../hooks/useImaging", () => ({
  useStudyMeasurements: () => ({
    data: measurements,
    isLoading: false,
    isError: false,
    isFetching: false,
    refetch: vi.fn(),
  }),
  useCreateMeasurement: () => ({ mutate: vi.fn(), isPending: false }),
  useDeleteMeasurement: () => ({ mutate: vi.fn(), isPending: false }),
  useUpdateMeasurement: () => ({ mutate: vi.fn(), isPending: false }),
  useSuggestTemplate: () => ({
    data: { template: "recist", fields: [{ type: "longest_diameter", name: "Target Lesion 1", unit: "mm" }], rationale: "CT" },
    isError: false,
  }),
  useAiExtractMeasurements: () => ({
    mutate: vi.fn(),
    isPending: false,
    isSuccess: false,
    isError: false,
  }),
}));

describe("MeasurementPanel source provenance", () => {
  afterEach(() => {
    resetStores();
  });

  it("renders a Source column", () => {
    renderWithProviders(<MeasurementPanel studyId={1} studyDate="2026-01-01" patientLabel="Test patient · MRN SYN-1" example={false} />);
    expect(screen.getByText("Source")).toBeInTheDocument();
  });

  it("labels clinician-entered and computed measurements with accessible text", () => {
    renderWithProviders(<MeasurementPanel studyId={1} studyDate="2026-01-01" patientLabel="Test patient · MRN SYN-1" example={false} />);

    // Not color-only: each provenance is conveyed by an explicit text label.
    expect(screen.getByText("Clinician")).toBeInTheDocument();
    expect(screen.getByText("AI / computed")).toBeInTheDocument();
    expect(screen.getByText("Unspecified")).toBeInTheDocument();
  });

  it("starts a measurement from the suggested template", async () => {
    const user = userEvent.setup();
    renderWithProviders(<MeasurementPanel studyId={1} studyDate="2026-01-01" patientLabel="Test patient · MRN SYN-1" example={false} />);
    await user.click(screen.getByRole("button", { name: "Target Lesion 1 (mm)" }));
    expect(screen.getByLabelText("Name")).toHaveValue("Target Lesion 1");
    expect(screen.getByLabelText("Unit")).toHaveValue("mm");
    expect(screen.getByLabelText("Target lesion")).toBeChecked();
  });
});
