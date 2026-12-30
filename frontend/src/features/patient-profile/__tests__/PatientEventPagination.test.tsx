import { describe, it, expect, afterEach, vi } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Route, Routes, useNavigate } from "react-router-dom";
import { http, HttpResponse } from "msw";
import { axe } from "vitest-axe";
import { server } from "@/test/mocks/server";
import { renderWithProviders, resetStores } from "@/test/utils";
import PatientProfilePage from "../pages/PatientProfilePage";
import { CaseOverviewTab } from "@/features/cases/pages/caseDetail/CaseOverviewTab";
import type { ClinicalCase } from "@/features/cases/types/case";

vi.mock("@/features/cases/pages/caseDetail/CaseTemplatePanel", () => ({
  CaseTemplatePanel: () => null,
}));

vi.mock("@/features/patient-profile/components/CollaborationPanel", () => ({
  CollaborationPanel: () => null,
}));

const originalCreateObjectURL = URL.createObjectURL;
const originalRevokeObjectURL = URL.revokeObjectURL;

afterEach(() => {
  URL.createObjectURL = originalCreateObjectURL;
  URL.revokeObjectURL = originalRevokeObjectURL;
  vi.restoreAllMocks();
  resetStores();
  server.resetHandlers();
});

function SwitchableProfileHarness() {
  const navigate = useNavigate();
  return (
    <div>
      <button type="button" onClick={() => navigate("/profiles/89")}>
        Switch to Patient 89
      </button>
      <Routes>
        <Route path="/profiles/:personId" element={<PatientProfilePage />} />
      </Routes>
    </div>
  );
}

describe("Patient event pagination, server CSV export, and patient switching", () => {
  it("withholds the chart and export when the profile ID differs from the route", async () => {
    server.use(
      http.get("/api/patients/88/profile", () => HttpResponse.json({
        data: { patient: { id: 89, mrn: "OTHER-89", first_name: "Other", last_name: "Patient" } },
      })),
      http.get("/api/patients/88/stats", () => HttpResponse.json({ data: {} })),
      http.get("/api/workspace/patients", () => HttpResponse.json({ data: [] })),
    );
    renderWithProviders(<SwitchableProfileHarness />, { initialRoute: "/profiles/88" });
    expect(await screen.findByText(/record could not be loaded/i)).toBeVisible();
    expect(screen.queryByText(/OTHER-89/)).toBeNull();
    expect(screen.queryByRole("button", { name: /export/i })).toBeNull();
    expect(screen.queryByRole("button", { name: "Team activity" })).toBeNull();
  });

  it("loads 2 pages with domain+id deduplication, handles load error + retry, exports complete server CSV, resets on patient switch, and passes axe", async () => {
    const user = userEvent.setup();
    const createObjectUrlSpy = vi.fn(() => "blob:mock-csv");
    const revokeObjectUrlSpy = vi.fn();
    URL.createObjectURL = createObjectUrlSpy;
    URL.revokeObjectURL = revokeObjectUrlSpy;
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});

    let seenProfileEventLimit: string | null = null;
    let eventsRequests = 0;
    const csvRequests: string[] = [];

    server.use(
      http.get("/api/patients/88/profile", ({ request }) => {
        seenProfileEventLimit = new URL(request.url).searchParams.get("event_limit");
        return HttpResponse.json({
          success: true,
          data: {
            patient: {
              id: 88,
              mrn: "M-88",
              first_name: "Ada",
              last_name: "Lovelace",
              date_of_birth: "1980-01-01",
              sex: "F",
              race: null,
              ethnicity: null,
              deceased_at: null,
            },
            conditions: [],
            medications: [],
            procedures: [],
            measurements: [
              { id: 10, domain: "measurement", concept_name: "Hemoglobin New", concept_code: null, start_date: "2026-12-20", end_date: null, value_numeric: 12.4, unit: "g/dL" },
              { id: 11, domain: "measurement", concept_name: "Hemoglobin Boundary", concept_code: null, start_date: "2026-12-10", end_date: null, value_numeric: 11.9, unit: "g/dL" },
            ],
            observations: [],
            visits: [],
            imaging: [],
            observation_periods: [],
            condition_eras: [],
            drug_eras: [],
            event_pages: {
              condition: { total: 0, has_more: false, next_cursor: null },
              medication: { total: 0, has_more: false, next_cursor: null },
              procedure: { total: 0, has_more: false, next_cursor: null },
              measurement: { total: 4, has_more: true, next_cursor: "cur-page-2" },
              observation: { total: 0, has_more: false, next_cursor: null },
              visit: { total: 0, has_more: false, next_cursor: null },
            },
          },
        });
      }),
      http.get("/api/patients/88/stats", () =>
        HttpResponse.json({
          success: true,
          data: { conditions: 0, medications: 0, procedures: 0, measurements: 4, observations: 0, visits: 0, notes: 0, imaging_studies: 0, genomic_variants: 0 },
        }),
      ),
      http.get("/api/patients/88/collaboration", () =>
        HttpResponse.json({ success: true, data: { threads: [], tasks: [], flags: [], decisions: [] } }),
      ),
      http.get("/api/patients/88/events", ({ request }) => {
        const params = new URL(request.url).searchParams;
        expect(params.get("domain")).toBe("measurement");
        expect(params.get("limit")).toBe("300");
        expect(params.get("cursor")).toBe("cur-page-2");
        eventsRequests += 1;
        // First request fails to exercise error & retry
        if (eventsRequests === 1) {
          return HttpResponse.json({ message: "Temporary failure" }, { status: 500 });
        }
        // Second request succeeds and includes boundary duplicate id: 11 plus two older measurements
        return HttpResponse.json({
          data: [
            { id: 11, domain: "measurement", concept_name: "Hemoglobin Boundary", concept_code: null, start_date: "2026-12-10", end_date: null, value_numeric: 11.9, unit: "g/dL" },
            { id: 9, domain: "measurement", concept_name: "Hemoglobin Older A", concept_code: null, start_date: "2026-11-15", end_date: null, value_numeric: 11.1, unit: "g/dL" },
            { id: 8, domain: "measurement", concept_name: "Hemoglobin Older B", concept_code: null, start_date: "2026-10-01", end_date: null, value_numeric: 10.8, unit: "g/dL" },
          ],
          meta: { total: 4, has_more: false, next_cursor: null },
        });
      }),
      http.get("/api/patients/88/events.csv", ({ request }) => {
        const domain = new URL(request.url).searchParams.get("domain") ?? "";
        csvRequests.push(domain);
        return new HttpResponse('"domain","concept_name"\n"measurement","All 4 rows"', {
          status: 200,
          headers: { "Content-Type": "text/csv;charset=utf-8" },
        });
      }),
      http.get("/api/patients/89/profile", () =>
        HttpResponse.json({
          success: true,
          data: {
            patient: {
              id: 89,
              mrn: "M-89",
              first_name: "Katherine",
              last_name: "Johnson",
              date_of_birth: "1970-01-01",
              sex: "F",
              race: null,
              ethnicity: null,
              deceased_at: null,
            },
            conditions: [],
            medications: [],
            procedures: [],
            measurements: [
              { id: 99, domain: "measurement", concept_name: "Glucose P89", concept_code: null, start_date: "2026-12-01", end_date: null, value_numeric: 95, unit: "mg/dL" },
            ],
            observations: [],
            visits: [],
            imaging: [],
            event_pages: {
              condition: { total: 0, has_more: false, next_cursor: null },
              medication: { total: 0, has_more: false, next_cursor: null },
              procedure: { total: 0, has_more: false, next_cursor: null },
              measurement: { total: 1, has_more: false, next_cursor: null },
              observation: { total: 0, has_more: false, next_cursor: null },
              visit: { total: 0, has_more: false, next_cursor: null },
            },
          },
        }),
      ),
      http.get("/api/patients/89/stats", () =>
        HttpResponse.json({
          success: true,
          data: { conditions: 0, medications: 0, procedures: 0, measurements: 1, observations: 0, visits: 0, notes: 0, imaging_studies: 0, genomic_variants: 0 },
        }),
      ),
      http.get("/api/patients/89/collaboration", () =>
        HttpResponse.json({ success: true, data: { threads: [], tasks: [], flags: [], decisions: [] } }),
      ),
    );

    const { container } = renderWithProviders(<SwitchableProfileHarness />, {
      initialRoute: "/profiles/88",
    });

    expect(await screen.findByRole("heading", { level: 1, name: "Ada Lovelace" })).toBeInTheDocument();
    expect(seenProfileEventLimit).toBe("300");

    // Open All records view -> partial status notice + domain count (2/4)
    await user.click(screen.getByRole("button", { name: "All records" }));
    expect(screen.getByRole("status")).toHaveTextContent(/partial history loaded/i);
    expect(screen.getByRole("button", { name: "Labs and vitals (2/4)" })).toBeInTheDocument();

    // Verify accessibility of partial status & controls
    const axeResults = await axe(container);
    expect(axeResults.violations.filter((v) => v.impact === "critical" || v.impact === "serious")).toEqual([]);

    // Server CSV export downloads complete selected CSV even while partial
    await user.click(screen.getByRole("button", { name: "Labs and vitals (2/4)" }));
    await user.click(screen.getByRole("button", { name: /export csv/i }));
    await waitFor(() => expect(csvRequests).toEqual(["measurement"]));
    expect(createObjectUrlSpy).toHaveBeenCalledTimes(1);

    // Load older measurements -> first attempt errors cleanly with alert + retry
    await user.click(screen.getByRole("button", { name: /load older measurements/i }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/unable to load older measurements/i);

    // Retry succeeds -> deduplicates boundary id: 11, renders 4 total, clears partial banner
    await user.click(screen.getByRole("button", { name: /retry measurements/i }));
    expect(await screen.findByText("Hemoglobin Older B")).toBeInTheDocument();
    expect(screen.getAllByText("Hemoglobin Boundary")).toHaveLength(1);
    expect(screen.getByRole("button", { name: "Labs and vitals (4)" })).toBeInTheDocument();
    expect(screen.queryByRole("status")).not.toBeInTheDocument();

    // Switch patient -> extra loaded events from Patient 88 must reset cleanly
    await user.click(screen.getByRole("button", { name: /switch to patient 89/i }));
    expect(await screen.findByRole("heading", { level: 1, name: "Katherine Johnson" })).toBeInTheDocument();
    expect(await screen.findByRole("navigation", { name: "Record views" })).toBeInTheDocument();
    expect(screen.queryByText("Hemoglobin Older B")).not.toBeInTheDocument();
  });

  it("CaseOverviewTab requests event_limit=300, warns on partial labs/list, and surfaces server CSV error without exporting truncated data", async () => {
    const user = userEvent.setup();
    let overviewEventLimit: string | null = null;
    const createObjectUrlSpy = vi.fn(() => "blob:mock");
    URL.createObjectURL = createObjectUrlSpy;

    server.use(
      http.get("/api/patients/91/profile", ({ request }) => {
        overviewEventLimit = new URL(request.url).searchParams.get("event_limit");
        return HttpResponse.json({
          success: true,
          data: {
            patient: {
              id: 91,
              mrn: "M-91",
              first_name: "Rosalind",
              last_name: "Franklin",
              date_of_birth: "1972-07-25",
              sex: "F",
              race: null,
              ethnicity: null,
              deceased_at: null,
            },
            conditions: [
              { id: 1, domain: "condition", concept_name: "Hypertension", concept_code: null, start_date: "2026-12-01", end_date: null },
            ],
            medications: [],
            procedures: [],
            measurements: [
              { id: 2, domain: "measurement", concept_name: "Creatinine", concept_code: null, start_date: "2026-12-01", end_date: null, value_numeric: 1.1, unit: "mg/dL" },
            ],
            observations: [],
            visits: [],
            imaging: [],
            event_pages: {
              condition: { total: 10, has_more: true, next_cursor: "c2" },
              medication: { total: 0, has_more: false, next_cursor: null },
              procedure: { total: 0, has_more: false, next_cursor: null },
              measurement: { total: 5, has_more: true, next_cursor: "m2" },
              observation: { total: 0, has_more: false, next_cursor: null },
              visit: { total: 0, has_more: false, next_cursor: null },
            },
          },
        });
      }),
      http.get("/api/patients/91/stats", () =>
        HttpResponse.json({
          success: true,
          data: { conditions: 10, medications: 0, procedures: 0, measurements: 5, observations: 0, visits: 0, notes: 0, imaging_studies: 0, genomic_variants: 0 },
        }),
      ),
      http.get("/api/patients/91/collaboration", () =>
        HttpResponse.json({ success: true, data: { threads: [], tasks: [], flags: [], decisions: [] } }),
      ),
      http.get("/api/patients/91/events.csv", () =>
        HttpResponse.json({ message: "Export error" }, { status: 500 }),
      ),
    );

    const mockCase = {
      id: 500,
      patient_id: 91,
      title: "Complex Case",
      status: "active",
      urgency: "routine",
      specialty: "oncology",
      board_template_id: null,
      structured_data: null,
      created_at: "2026-12-01T00:00:00Z",
      updated_at: "2026-12-01T00:00:00Z",
    } as unknown as ClinicalCase;

    renderWithProviders(<CaseOverviewTab clinicalCase={mockCase} onEdit={() => {}} />);

    expect(await screen.findByText(/partial history loaded for summary/i)).toBeInTheDocument();
    expect(overviewEventLimit).toBe("300");
    // Switch to List -> click Export CSV -> server 500 must show alert and NOT fall back to truncated client CSV
    await user.click(screen.getByRole("button", { name: "All records" }));
    await user.click(screen.getByRole("button", { name: /export csv/i }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/complete csv could not be exported/i);
    expect(createObjectUrlSpy).not.toHaveBeenCalled();
  });
});
