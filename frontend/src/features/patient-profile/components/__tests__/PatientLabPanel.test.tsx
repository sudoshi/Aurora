import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ok, route } from "@/test/api";
import { renderWithProviders, resetStores } from "@/test/utils";
import type { ClinicalEvent } from "../../types/profile";
import { PatientLabPanel } from "../PatientLabPanel";
import { RecordPanelContext } from "../record/RecordPanelContext";

const lab = (id: number, name: string, date: string, value: number | null, extra: Partial<ClinicalEvent> = {}): ClinicalEvent => ({
  id, domain: "measurement", concept_name: name, concept_code: name, start_date: date, end_date: null, value_numeric: value, unit: "mmol/L", ...extra,
});
const range = { reference_range_low: 3.5, reference_range_high: 5 };
const events = [
  lab(1, "Potassium", "2024-01-01", 5.6, range), lab(3, "Potassium", "2024-03-01", 4.2, range), lab(2, "Potassium", "2024-02-01", 3, range),
  lab(4, "Sodium", "2024-03-02", 128, { reference_range_low: 135, reference_range_high: 145 }),
  lab(5, "Lactate", "2024-01-01", 1), lab(6, "Lactate", "2024-01-05", 1),
  lab(7, "Blood culture", "2024-03-04", null, { value_as_string: "No growth", unit: null }),
  { ...lab(8, "Hypokalaemia", "2024-01-01", null), domain: "condition" as const },
];

const names = () => within(screen.getByRole("region", { name: "Results by test" })).getAllByRole("checkbox").map((c) => c.getAttribute("aria-label")?.replace("Select ", ""));
const rowOf = (name: string) => screen.getByRole("checkbox", { name: `Select ${name}` }).closest("tr") as HTMLElement;

afterEach(() => { resetStores(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe("PatientLabPanel", () => {
  it("says so when nothing was measured", () => {
    renderWithProviders(<PatientLabPanel patientId={7} events={[events[7]]} />);
    expect(screen.getByText("No laboratory results or vital signs are recorded.")).toBeInTheDocument();
  });

  it("shows the newest value, its change, its range and whether it is outside", () => {
    renderWithProviders(<PatientLabPanel patientId={7} events={events} />);
    const cells = (name: string) => [...rowOf(name).children].slice(2).map((c) => c.textContent);
    expect(cells("Potassium")).toEqual(["4.2 mmol/L", "+1.2", "3.5 to 5 mmol/L", "", "Mar 1, 2024"]);
    expect(cells("Sodium")).toEqual(["128 mmol/LLow", "", "135 to 145 mmol/L", "1 result", "Mar 2, 2024"]);
    expect(cells("Lactate").slice(0, 3)).toEqual(["1 mmol/L", "No change", "No range reported"]);
  });

  it("separates tests out of range now from those that ever were", async () => {
    renderWithProviders(<PatientLabPanel patientId={7} events={events} />);
    expect(names()).toEqual(["Lactate", "Potassium", "Sodium"]);
    expect(screen.getByText("No growth")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Latest out of range 1" }));
    expect(names()).toEqual(["Sodium"]);
    expect(screen.queryByText("No growth")).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Ever out of range 2" }));
    expect(names()).toEqual(["Potassium", "Sodium"]);
    await userEvent.type(screen.getByLabelText("Search tests"), " POTA");
    expect(names()).toEqual(["Potassium"]);
    await userEvent.type(screen.getByLabelText("Search tests"), "zzz");
    expect(screen.getByText("No test matches.")).toBeInTheDocument();
  });

  it("lists every result newest first and reads out the nearest one on the chart", async () => {
    renderWithProviders(<PatientLabPanel patientId={7} events={events} />);
    const toggle = screen.getByRole("button", { name: "Potassium" });
    await userEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    const chart = screen.getByRole("img", { name: "Potassium: 3 results from Jan 1, 2024 to Mar 1, 2024, latest 4.2 mmol/L" });
    const detail = chart.closest(".lab-detail") as HTMLElement;
    expect(within(detail).getAllByRole("row").slice(1).map((r) => r.children[0].textContent + " " + r.children[1].textContent))
      .toEqual(["Mar 1, 2024 4.2 mmol/L", "Feb 1, 2024 3 mmol/LLow", "Jan 1, 2024 5.6 mmol/LHigh"]);
    vi.spyOn(chart, "getBoundingClientRect").mockReturnValue(new DOMRect(0, 0, 200, 100));
    fireEvent.pointerMove(chart, { clientX: 100 });
    expect(chart.querySelector(".spectrum-tip")).toHaveTextContent("3 mmol/LFeb 1, 2024, low");
    fireEvent.pointerMove(chart, { clientX: 199 });
    expect(chart.querySelector(".spectrum-tip")).toHaveTextContent("4.2 mmol/LMar 1, 2024");
    fireEvent.pointerLeave(chart);
    expect(chart.querySelector(".spectrum-tip")).toBeNull();
    await userEvent.click(toggle);
    expect(chart).not.toBeInTheDocument();
  });

  it("flags the latest result of each selected test", async () => {
    const sent = route("post", "/api/patients/7/flags", () => ok({ id: 1 }, 201));
    renderWithProviders(<PatientLabPanel patientId={7} events={events} />);
    await userEvent.click(screen.getByRole("checkbox", { name: "Select Sodium" }));
    expect(screen.getByRole("toolbar", { name: "Selection" })).toHaveTextContent("1 test selected");
    await userEvent.click(screen.getByRole("checkbox", { name: "Select Potassium" }));
    expect(screen.queryByRole("button", { name: "Discuss" })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Flag" }));
    const dialog = within(screen.getByRole("dialog", { name: "Flag 2 records" }));
    expect(dialog.getByText("Potassium, Sodium")).toBeInTheDocument();
    await userEvent.type(dialog.getByLabelText("What needs review"), "Recheck");
    await userEvent.click(dialog.getByRole("button", { name: "Save flag" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(sent.map((s) => (s.body as { record_ref: string }).record_ref)).toEqual(["measurement:3", "measurement:4"]);
  });

  it("exports every value of the selected tests, and only those", async () => {
    let file: Blob | undefined;
    let name = "";
    vi.stubGlobal("URL", Object.assign(URL, { createObjectURL: (b: Blob) => { file = b; return "blob:x"; }, revokeObjectURL: vi.fn() }));
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) { name = this.download; });
    renderWithProviders(<PatientLabPanel patientId={7} events={events} />);
    await userEvent.click(screen.getByRole("checkbox", { name: "Select Potassium" }));
    await userEvent.click(screen.getByRole("button", { name: "Export CSV" }));
    expect(name).toBe("patient-7-selected-labs.csv");
    const lines = (await (file as Blob).text()).split("\n");
    expect(lines).toHaveLength(4);
    expect(lines[1]).toBe('"measurement","Potassium","Potassium","2024-01-01","","5.6","mmol/L"');
    expect(lines.slice(1).every((l) => l.includes("Potassium"))).toBe(true);
    await userEvent.click(screen.getByRole("button", { name: "Clear" }));
    expect(screen.queryByRole("toolbar", { name: "Selection" })).not.toBeInTheDocument();
  });

  it("anchors a discussion to the selected tests", async () => {
    const openPanel = vi.fn();
    renderWithProviders(<RecordPanelContext value={{ openPanel }}><PatientLabPanel patientId={7} events={events} /></RecordPanelContext>);
    await userEvent.click(screen.getByRole("checkbox", { name: "Select Lactate" }));
    await userEvent.click(screen.getByRole("button", { name: "Discuss" }));
    expect(openPanel).toHaveBeenCalledExactlyOnceWith("discuss", ["measurement:6"]);
  });
});
