import { describe, it, expect } from "vitest";
import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "@/test/utils";
import { PatientTimeline } from "../PatientTimeline";
import type { ClinicalEvent } from "../../types/profile";

const base = { concept_code: null, end_date: null } as const;
const events: ClinicalEvent[] = [
  { ...base, id: 1, domain: "condition", concept_name: "Type 2 diabetes mellitus", start_date: "2020-03-01" },
  { ...base, id: 2, domain: "medication", concept_name: "Metformin", start_date: "2020-03-05", end_date: "2023-12-01", dose_value: 500, dose_unit: "mg" },
  { ...base, id: 3, domain: "measurement", concept_name: "Hemoglobin A1c", start_date: "2023-01-10", value_numeric: 7.2, unit: "%" },
  { ...base, id: 4, domain: "measurement", concept_name: "Creatinine", start_date: "2023-01-10", value_numeric: 1.1, unit: "mg/dL" },
];

describe("PatientTimeline", () => {
  it("marks open problems as running to now and merges results from one day", () => {
    renderWithProviders(<PatientTimeline events={events} />);
    expect(screen.getByRole("button", { name: "Type 2 diabetes mellitus, Mar 1, 2020 to now" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Metformin, Mar 5, 2020 to Dec 1, 2023" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Hemoglobin A1c, Jan 10, 2023, and 1 more that day" })).toBeInTheDocument();
  });

  it("shows what a mark records and closes it again", async () => {
    const user = userEvent.setup();
    renderWithProviders(<PatientTimeline events={events} />);
    await user.click(screen.getByRole("button", { name: /^Hemoglobin A1c/ }));
    expect(screen.getByText(/7\.2 %/)).toBeInTheDocument();
    expect(screen.getByText(/1\.1 mg\/dL/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Close" }));
    expect(screen.queryByText(/7\.2 %/)).not.toBeInTheDocument();
  });

  it("hides a record type and dims marks outside the search", async () => {
    const user = userEvent.setup();
    renderWithProviders(<PatientTimeline events={events} />);
    const types = screen.getByRole("group", { name: "Record types" });
    await user.click(within(types).getByRole("button", { name: "Medications (1)" }));
    expect(screen.queryByRole("button", { name: /^Metformin/ })).not.toBeInTheDocument();
    await user.type(screen.getByRole("searchbox", { name: "Highlight records" }), "creat");
    expect(screen.getByRole("button", { name: /^Type 2/ })).toHaveClass("is-dim");
    expect(screen.getByRole("button", { name: /^Hemoglobin/ })).not.toHaveClass("is-dim");
  });

  it("moves through time once a period is chosen", async () => {
    const user = userEvent.setup();
    renderWithProviders(<PatientTimeline events={events} />);
    expect(screen.getByRole("button", { name: "Earlier" })).toBeDisabled();
    await user.click(screen.getByRole("button", { name: "1 year" }));
    expect(screen.queryByRole("button", { name: /^Metformin/ })).not.toBeInTheDocument();
    for (let i = 0; i < 30 && !screen.queryByRole("button", { name: /^Metformin/ }); i++) await user.click(screen.getByRole("button", { name: "Earlier" }));
    expect(screen.getByRole("button", { name: /^Metformin/ })).toBeInTheDocument();
  });

  it("says so when nothing is dated", () => {
    renderWithProviders(<PatientTimeline events={[]} />);
    expect(screen.getByText("No dated records to place on a timeline.")).toBeInTheDocument();
  });
});
