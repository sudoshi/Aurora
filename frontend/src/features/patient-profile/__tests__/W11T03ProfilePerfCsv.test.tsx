import { describe, it, expect, afterEach } from "vitest";
import { screen, waitFor, fireEvent } from "@testing-library/react";
import { Route, Routes } from "react-router-dom";
import { http, HttpResponse } from "msw";
import { server } from "@/test/mocks/server";
import { renderWithProviders, resetStores } from "@/test/utils";
import { groupEventsByVisit } from "../utils/visitGrouping";
import { eventsToCsv, formatCsvCell } from "../utils/csvExport";
import { fetchPatientProfile, fetchPatientStats } from "../api/profileApi";
import PatientProfilePage from "../pages/PatientProfilePage";
import CopilotPage from "@/features/copilot/pages/CopilotPage";
import type { ClinicalEvent } from "../types/profile";

afterEach(() => {
  resetStores();
  server.resetHandlers();
});

function makeEvent(overrides: Partial<ClinicalEvent> & { id: number; domain: ClinicalEvent["domain"]; start_date: string }): ClinicalEvent {
  return {
    concept_name: `${overrides.domain}-${overrides.id}`,
    concept_code: null,
    end_date: null,
    ...overrides,
  };
}

/** Reference O(V * N) algorithm matching the original PatientVisitView semantics. */
function naiveGroupEventsByVisit(events: ClinicalEvent[]) {
  const visits = [...events.filter((e) => e.domain === "visit")].sort(
    (a, b) => new Date(b.start_date).getTime() - new Date(a.start_date).getTime(),
  );
  const nonVisitEvents = events.filter((e) => e.domain !== "visit");
  const assignedIds = new Set<number>();
  const visitGroups = visits.map((visit) => {
    const visitStart = new Date(visit.start_date).getTime();
    const visitEnd = visit.end_date ? new Date(visit.end_date).getTime() : visitStart;
    const binned: ClinicalEvent[] = [];
    nonVisitEvents.forEach((e, idx) => {
      if (assignedIds.has(idx)) return;
      const eDate = new Date(e.start_date).getTime();
      if (eDate >= visitStart && eDate <= visitEnd) {
        binned.push(e);
        assignedIds.add(idx);
      }
    });
    return { visit, events: binned };
  });
  const unassociated = nonVisitEvents.filter((_, idx) => !assignedIds.has(idx));
  return { visitGroups, unassociated };
}

describe("W11-T03 PatientVisitView interval indexing", () => {
  it("matches naive grouping exactly across overlapping, nested, tied, and point visits", () => {
    const events: ClinicalEvent[] = [
      // Long inpatient stay overlapping two shorter visits
      makeEvent({ id: 1, domain: "visit", concept_name: "Long Stay", start_date: "2026-01-01", end_date: "2026-01-31" }),
      // Nested mid-month visit (newer start_date => higher priority than Long Stay)
      makeEvent({ id: 2, domain: "visit", concept_name: "Mid Procedure", start_date: "2026-01-10", end_date: "2026-01-15" }),
      // Tied start_date with visit 2, longer end_date
      makeEvent({ id: 3, domain: "visit", concept_name: "Mid Tied", start_date: "2026-01-10", end_date: "2026-01-20" }),
      // Point-in-time outpatient visit (end_date null)
      makeEvent({ id: 4, domain: "visit", concept_name: "Outpatient", start_date: "2026-02-05", end_date: null }),
      // Non-visit events in mixed order
      makeEvent({ id: 101, domain: "condition", start_date: "2025-12-31" }), // before all visits
      makeEvent({ id: 102, domain: "measurement", start_date: "2026-01-05" }), // Long Stay only
      makeEvent({ id: 103, domain: "medication", start_date: "2026-01-12" }), // matches 2, 3, 1 -> must go to 2
      makeEvent({ id: 104, domain: "procedure", start_date: "2026-01-18" }), // matches 3, 1 -> must go to 3
      makeEvent({ id: 105, domain: "observation", start_date: "2026-01-25" }), // matches 1 only
      makeEvent({ id: 106, domain: "measurement", start_date: "2026-02-05" }), // matches point visit 4
      makeEvent({ id: 107, domain: "condition", start_date: "2026-02-06" }), // after point visit
      makeEvent({ id: 108, domain: "medication", start_date: "2026-01-12" }), // second event in visit 2 (order preserved)
    ];

    const expected = naiveGroupEventsByVisit(events);
    const actual = groupEventsByVisit(events);

    expect(actual.visitGroups.map((g) => g.visit.id)).toEqual(
      expected.visitGroups.map((g) => g.visit.id),
    );
    expect(actual.visitGroups.map((g) => g.events.map((e) => e.id))).toEqual(
      expected.visitGroups.map((g) => g.events.map((e) => e.id)),
    );
    expect(actual.unassociated.map((e) => e.id)).toEqual(
      expected.unassociated.map((e) => e.id),
    );
  });

  it("leaves earlier events unassociated when a visit has a null or blank start_date (admission_date)", () => {
    const events: ClinicalEvent[] = [
      makeEvent({
        id: 10,
        domain: "visit",
        concept_name: "Undated Admission",
        start_date: null as unknown as string,
        end_date: "2026-06-01",
      }),
      makeEvent({
        id: 11,
        domain: "visit",
        concept_name: "Blank Start Visit",
        start_date: "",
        end_date: "2026-06-01",
      }),
      makeEvent({ id: 201, domain: "condition", start_date: "2020-03-15" }),
      makeEvent({ id: 202, domain: "measurement", start_date: "2026-05-01" }),
    ];

    const { visitGroups, unassociated } = groupEventsByVisit(events);
    expect(visitGroups).toHaveLength(2);
    expect(visitGroups[0].events).toHaveLength(0);
    expect(visitGroups[1].events).toHaveLength(0);
    expect(unassociated.map((e) => e.id)).toEqual([201, 202]);
  });

  it("groups 57,000 events across 600 overlapping visits well under 2 seconds", () => {
    const baseMs = Date.UTC(2020, 0, 1);
    const dayMs = 86_400_000;
    const events: ClinicalEvent[] = [];

    for (let v = 0; v < 600; v++) {
      const start = new Date(baseMs + v * 3 * dayMs).toISOString();
      const end = new Date(baseMs + (v * 3 + 10) * dayMs).toISOString();
      events.push(
        makeEvent({ id: v + 1, domain: "visit", start_date: start, end_date: end }),
      );
    }

    const totalNonVisits = 56_400;
    for (let i = 0; i < totalNonVisits; i++) {
      const dayOffset = i % 2000;
      events.push(
        makeEvent({
          id: 10_000 + i,
          domain: i % 2 === 0 ? "measurement" : "medication",
          start_date: new Date(baseMs + dayOffset * dayMs).toISOString(),
        }),
      );
    }

    const t0 = performance.now();
    const { visitGroups, unassociated } = groupEventsByVisit(events);
    const elapsedMs = performance.now() - t0;

    expect(visitGroups).toHaveLength(600);
    const assignedTotal = visitGroups.reduce((sum, g) => sum + g.events.length, 0);
    expect(assignedTotal + unassociated.length).toBe(totalNonVisits);
    expect(assignedTotal).toBeGreaterThan(40_000);
    expect(elapsedMs).toBeLessThan(2000);
  });
});

describe("W11-T03 profile ?sections= and /stats normalization", () => {
  it("keeps full default when sections omitted and normalizes imaging_studies & genomic_variants", async () => {
    let seenUrl = "";
    server.use(
      http.get("/api/patients/55/profile", ({ request }) => {
        seenUrl = request.url;
        return HttpResponse.json({
          success: true,
          data: {
            patient: { id: 55, mrn: "M55", first_name: "A", last_name: "B", date_of_birth: null, sex: "F", race: null, ethnicity: null, deceased_at: null },
            conditions: [],
            medications: [],
            procedures: [],
            measurements: [],
            observations: [],
            visits: [],
            notes: [{ id: 1, note_type: "progress", title: "Note", content: "Hi", author: null, authored_at: "2026-01-01", visit_id: null }],
            imaging: [],
            genomics: [],
          },
        });
      }),
      http.get("/api/patients/55/stats", () =>
        HttpResponse.json({
          success: true,
          data: {
            conditions: 3,
            medications: 2,
            procedures: 1,
            measurements: 10,
            observations: 4,
            visits: 2,
            notes: 7,
            imaging_studies: 5,
            genomic_variants: 12,
          },
        }),
      ),
    );

    const profile = await fetchPatientProfile(55);
    const parsedUrl = new URL(seenUrl);
    expect(parsedUrl.searchParams.get("sections")).toBeNull();
    expect(parsedUrl.searchParams.get("records_only")).toBe("1");
    expect(profile.notes).toHaveLength(1);

    const stats = await fetchPatientStats(55);
    expect(stats.imaging_studies).toBe(5);
    expect(stats.imaging).toBe(5);
    expect(stats.genomic_variants).toBe(12);
    expect(stats.genomics).toBe(12);
  });

  it("PatientProfilePage requests trimmed sections with records_only=1, shows normalized /stats counts, and never hides tabs when /stats fails", async () => {
    let requestedSections: string | null = null;
    let requestedRecordsOnly: string | null = null;

    const baseProfile = {
      patient: {
        id: 77,
        mrn: "M-77",
        first_name: "Grace",
        last_name: "Hopper",
        date_of_birth: "1975-01-01",
        sex: "F",
        race: null,
        ethnicity: null,
        deceased_at: null,
      },
      conditions: [],
      medications: [],
      procedures: [],
      measurements: [],
      observations: [],
      visits: [],
      imaging: [],
      observation_periods: [],
      condition_eras: [],
      drug_eras: [],
    };

    // Case 1: /stats returns imaging_studies & genomic_variants
    server.use(
      http.get("/api/patients/77/profile", ({ request }) => {
        const searchParams = new URL(request.url).searchParams;
        requestedSections = searchParams.get("sections");
        requestedRecordsOnly = searchParams.get("records_only");
        return HttpResponse.json({ success: true, data: baseProfile });
      }),
      http.get("/api/patients/77/stats", () =>
        HttpResponse.json({
          success: true,
          data: {
            conditions: 0,
            medications: 0,
            procedures: 0,
            measurements: 0,
            observations: 0,
            visits: 0,
            notes: 4,
            imaging_studies: 3,
            genomic_variants: 19,
          },
        }),
      ),
      http.get("/api/patients/77/collaboration", () =>
        HttpResponse.json({ success: true, data: { threads: [], tasks: [], flags: [], decisions: [] } }),
      ),
    );

    const { unmount } = renderWithProviders(
      <Routes>
        <Route path="/profiles/:personId" element={<PatientProfilePage />} />
      </Routes>,
      { initialRoute: "/profiles/77" },
    );

    expect(await screen.findByRole("heading", { level: 1, name: "Grace Hopper" })).toBeInTheDocument();
    expect(requestedSections).toBe(
      "conditions,medications,procedures,measurements,observations,visits,imaging,condition_eras,drug_eras,observation_periods",
    );
    expect(requestedRecordsOnly).toBe("1");
    expect(await screen.findByRole("button", { name: /imaging.*\(3\)/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /genomics.*\(19\)/i })).toBeInTheDocument();
    unmount();

    // Case 2: /stats fails with 500 -> Imaging and Genomics tabs MUST remain visible
    server.use(
      http.get("/api/patients/77/stats", () =>
        HttpResponse.json({ message: "Stats unavailable" }, { status: 500 }),
      ),
    );

    renderWithProviders(
      <Routes>
        <Route path="/profiles/:personId" element={<PatientProfilePage />} />
      </Routes>,
      { initialRoute: "/profiles/77" },
    );

    expect(await screen.findByRole("heading", { level: 1, name: "Grace Hopper" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^imaging$/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^genomics$/i })).toBeInTheDocument();
  });

  it("CopilotPage requests only conditions,medications sections without event_limit", async () => {
    let copilotSections: string | null = null;
    let copilotEventLimit: string | null = null;
    server.use(
      http.get("/api/patients/9/profile", ({ request }) => {
        const params = new URL(request.url).searchParams;
        copilotSections = params.get("sections");
        copilotEventLimit = params.get("event_limit");
        return HttpResponse.json({
          success: true,
          data: {
            patient: { id: 9, mrn: "M9", first_name: "Alan", last_name: "Turing", sex: "M" },
            conditions: [{ id: 1, domain: "condition", concept_name: "Asthma", concept_code: null, start_date: "2026-01-01", end_date: null }],
            medications: [],
          },
        });
      }),
    );

    renderWithProviders(<CopilotPage />);
    const input = screen.getByRole("combobox");
    fireEvent.change(input, { target: { value: "9" } });
    fireEvent.click(screen.getByRole("button", { name: /load patient/i }));

    await waitFor(() => expect(screen.getByText(/Alan Turing/i)).toBeInTheDocument());
    expect(copilotSections).toBe("conditions,medications");
    expect(copilotEventLimit).toBeNull();
  });
});

describe("W11-T03 CSV quoting, escaping, and formula neutralization", () => {
  it("quotes all fields, doubles embedded quotes, preserves newlines, and neutralizes formula-leading user text", () => {
    expect(formatCsvCell("plain")).toBe('"plain"');
    expect(formatCsvCell('has "quote", comma')).toBe('"has ""quote"", comma"');
    expect(formatCsvCell("=SUM(A1:A5)")).toBe('"\'=SUM(A1:A5)"');
    expect(formatCsvCell("+cmd|' /C calc'!A0")).toBe('"\'+cmd|\' /C calc\'!A0"');
    expect(formatCsvCell("-1+1")).toBe('"\'-1+1"');
    expect(formatCsvCell("@SUM(1+1)")).toBe('"\'@SUM(1+1)"');
    expect(formatCsvCell("\t=HYPERLINK(\"http://evil\")")).toBe('"\'\t=HYPERLINK(""http://evil"")"');
    expect(formatCsvCell("  =2+2")).toBe('"\'  =2+2"');
    expect(formatCsvCell(-2.5)).toBe('"-2.5"');

    const csv = eventsToCsv([
      makeEvent({
        id: 1,
        domain: "observation",
        concept_code: "C,1",
        concept_name: '=HYPERLINK("http://x","click")',
        start_date: "2026-01-01",
        end_date: null,
        value_as_string: "+2+2\nline2",
        unit: '"mg/dL"',
      }),
      makeEvent({
        id: 2,
        domain: "measurement",
        concept_code: "M2",
        concept_name: "Temperature delta",
        start_date: "2026-01-02",
        value_numeric: -1.5,
        unit: "C",
      }),
    ]);

    const lines = csv.split("\n");
    expect(lines[0]).toBe('"domain","concept_code","concept_name","start_date","end_date","value","unit"');
    expect(csv).toContain('"\'=HYPERLINK(""http://x"",""click"")"');
    expect(csv).toContain('"\'+2+2\nline2"');
    expect(csv).toContain('"""mg/dL"""');
    expect(csv).toContain('"-1.5"');
  });
});
