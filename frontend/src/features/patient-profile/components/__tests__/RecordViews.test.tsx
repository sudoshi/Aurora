import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { fail, localIso, ok, paged, rosterPatient, route } from "@/test/api";
import { renderWithProviders, resetStores } from "@/test/utils";
import type { ClinicalEvent } from "../../types/profile";
import { EraTimeline } from "../EraTimeline";
import { PatientNotesTab } from "../PatientNotesTab";
import { PatientsLikeThis } from "../PatientsLikeThis";
import { PatientVisitView } from "../PatientVisitView";

const event = (id: number, domain: ClinicalEvent["domain"], name: string, start: string, overrides: Partial<ClinicalEvent> = {}): ClinicalEvent => ({ id, domain, concept_name: name, concept_code: null, start_date: start, end_date: null, ...overrides });

afterEach(() => { vi.useRealTimers(); resetStores(); });

describe("Visits", () => {
  it("files each record under the visit it falls in, newest visit first", async () => {
    const user = userEvent.setup();
    renderWithProviders(<PatientVisitView patientId={7} events={[
      event(1, "visit", "outpatient", localIso(2026, 1, 5)),
      event(2, "visit", "inpatient", localIso(2026, 3, 1), { end_date: localIso(2026, 3, 4) }),
      event(3, "measurement", "Hemoglobin", localIso(2026, 3, 2), { value_numeric: 8.1, unit: "g/dL", reference_range_low: 12, reference_range_high: 16 }),
      event(4, "medication", "Ondansetron", localIso(2026, 3, 3)),
      event(5, "condition", "Fatigue", localIso(2026, 2, 1)),
    ]} />);
    const visits = screen.getAllByRole("button", { expanded: false }).filter((button) => button.classList.contains("row"));
    expect(visits.map((button) => button.querySelector("strong")?.textContent)).toEqual(["Inpatient", "Outpatient"]);
    expect(visits[0]).toHaveTextContent("Mar 1, 2026 to Mar 4, 2026, 3 days");
    expect(visits[1]).toBeDisabled();
    expect(visits[1]).toHaveTextContent("No records in this period");
    expect(screen.queryByText("Hemoglobin")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Expand all" }));
    expect(screen.getByText("Hemoglobin").closest("li")).toHaveTextContent("8.1 g/dL");
    expect(screen.getByText("Outside any visit (1)").closest("details")).toHaveTextContent("Fatigue");
    await user.click(visits[0]);
    expect(screen.queryByText("Hemoglobin")).not.toBeInTheDocument();
  });
  it("keeps a result taken during the day of a one-day visit in that visit", () => {
    renderWithProviders(<PatientVisitView patientId={7} events={[
      event(1, "visit", "outpatient", "2026-03-04T00:00:00.000000Z"),
      event(2, "measurement", "Hemoglobin", "2026-03-04T09:30:00.000000Z"),
    ]} />);
    expect(screen.queryByText("Outside any visit (1)")).not.toBeInTheDocument();
  });
});

describe("Continuous periods", () => {
  it("places periods on one scale and marks those still running", () => {
    vi.useFakeTimers({ now: new Date(2026, 0, 1), toFake: ["Date"] });
    renderWithProviders(<EraTimeline
      drugEras={[{ id: 1, drug_name: "Imatinib", drug_code: null, start_date: "2025-01-01", end_date: null, gap_days: 12 }]}
      conditionEras={[{ id: 1, condition_name: "Anemia", condition_code: null, start_date: "2024-01-01", end_date: "2025-01-01", occurrence_count: 3 }]} />);
    const rows = screen.getAllByRole("listitem");
    expect(rows.map((row) => row.getAttribute("title"))).toEqual(["Jan 1, 2024 to Jan 1, 2025, 3 entries", "Jan 1, 2025 to now, 12 days without a supply"]);
    const bars = rows.map((row) => row.querySelector<HTMLElement>(".era-bar"));
    expect(parseFloat(bars[0]?.style.left ?? "")).toBe(0);
    expect(parseFloat(bars[0]?.style.width ?? "")).toBeCloseTo(50, 0);
    expect(parseFloat(bars[1]?.style.left ?? "") + parseFloat(bars[1]?.style.width ?? "")).toBeCloseTo(100, 5);
  });
});

describe("Notes", () => {
  const note = (id: number, title: string | null, content: string) => ({ id, note_type: "progress_note", title, content, author: "Mara Quill", authored_at: localIso(2026, 2, id), visit_id: null });

  it("opens the newest note, then the chosen one, and starts over on the next page", async () => {
    const user = userEvent.setup();
    const loads = route("get", "/api/patients/7/notes", ({ query }) => (query.page === "1"
      ? paged([note(3, "Clinic", "Feels well."), note(2, null, "Scan reviewed.")], { last_page: 2, total: 3 })
      : paged([note(1, "First visit", "Referred.")], { page: 2, last_page: 2, total: 3 })));
    renderWithProviders(<PatientNotesTab patientId={7} />);
    expect(await screen.findByRole("article", { name: "Clinic" })).toHaveTextContent("Feels well.");
    await user.click(screen.getByRole("button", { name: /^Progress note ?Feb 2, 2026/ }));
    expect(screen.getByRole("article", { name: "Note" })).toHaveTextContent("Scan reviewed.");
    expect(screen.getByRole("button", { name: "Newer" })).toBeDisabled();
    await user.click(screen.getByRole("button", { name: "Older" }));
    expect(await screen.findByRole("article", { name: "First visit" })).toHaveTextContent("Referred.");
    expect(screen.getByRole("button", { name: "Older" })).toBeDisabled();
    expect(loads.map(({ query }) => query.page)).toEqual(["1", "2"]);
  });

  it("tells a failure from an empty record", async () => {
    const user = userEvent.setup();
    route("get", "/api/patients/7/notes", (_, count) => (count === 1 ? fail(500) : paged([])));
    renderWithProviders(<PatientNotesTab patientId={7} />);
    await screen.findByText("The notes could not be loaded.");
    await user.click(screen.getByRole("button", { name: /retry|try again/i }));
    expect(await screen.findByText("No clinical notes are recorded.")).toBeInTheDocument();
  });
});

describe("Matches by AI summary", () => {
  beforeEach(() => { route("get", "/api/workspace/patients", () => ok([rosterPatient({ id: 8, first_name: "Otto", last_name: "Brill" })])); });

  it("asks to prepare a patient that has no embedding, then lists the matches", async () => {
    const user = userEvent.setup();
    let prepared = false;
    route("post", "/api/ai/similarity/search", () => (prepared
      ? ok({ query_patient_id: 7, results: [{ patient_id: 8, score: 0.914, shared_conditions: ["Sarcoma"], shared_medications: [], key_differences: ["Age"], outcome_summary: "Stable" }, { patient_id: 99, score: 0.5, shared_conditions: [], shared_medications: [], key_differences: [], outcome_summary: null }] })
      : fail(404, "No embedding")));
    const embeds = route("post", "/api/ai/similarity/embed", (_, count) => { if (count === 1) return fail(503); prepared = true; return ok(null); });
    renderWithProviders(<PatientsLikeThis patientId={7} />);
    expect(await screen.findByText("This patient is not prepared yet")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Prepare this patient" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("could not prepare this patient");
    await user.click(screen.getByRole("button", { name: "Prepare this patient" }));
    const match = within((await screen.findByRole("link", { name: "Brill, Otto · MRN SYN-8" })).closest("li") as HTMLElement);
    expect(match.getByText("91%")).toBeInTheDocument();
    expect(match.queryByText("Shared medications")).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Aurora ID 99" })).toHaveAttribute("href", "/profiles/99");
    expect(embeds[1].body).toEqual({ patient_id: 7 });
  });

  it("withholds matches returned for a different source patient", async () => {
    route("post", "/api/ai/similarity/search", () => ok({ query_patient_id: 9, results: [] }));
    renderWithProviders(<PatientsLikeThis patientId={7} />);
    expect(await screen.findByText(/Unable to search by AI summary/)).toBeVisible();
    expect(screen.queryByText("No match yet")).not.toBeInTheDocument();
  });
});
