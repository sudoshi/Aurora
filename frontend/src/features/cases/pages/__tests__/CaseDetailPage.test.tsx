import { describe, it, expect, beforeAll, afterEach } from "vitest";
import { screen, waitFor, fireEvent } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { Routes, Route } from "react-router-dom";
import { server } from "@/test/mocks/server";
import { renderWithProviders, resetStores } from "@/test/utils";
import CaseDetailPage from "../CaseDetailPage";

// jsdom has no ResizeObserver; the patient timeline observes its container width.
beforeAll(() => {
  if (!("ResizeObserver" in globalThis)) {
    class ResizeObserverStub {
      observe(): void {}
      unobserve(): void {}
      disconnect(): void {}
    }
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (globalThis as any).ResizeObserver = ResizeObserverStub;
  }
});

afterEach(() => {
  resetStores();
  server.resetHandlers();
});

const CASE_ID = 42;
const PATIENT_ID = 7;

// A representative populated tumor-board case linked to a patient with a small
// cross-domain clinical profile, so the header, collapsible context, tab bar,
// demographics card, and the populated Clinical Events control bar all render.
const mockCase = {
  id: CASE_ID,
  title: "Stage III Colorectal Tumor Board",
  specialty: "oncology",
  urgency: "urgent",
  status: "active",
  patient_id: PATIENT_ID,
  patient: { id: PATIENT_ID, mrn: "MRN-0007", first_name: "Jane", last_name: "Doe" },
  case_type: "tumor_board",
  template_id: null,
  state: null,
  structured_data: null,
  clinical_question: "Is the patient a candidate for neoadjuvant therapy?",
  summary: "62yo with newly diagnosed locally advanced colorectal carcinoma.",
  created_by: 1,
  scheduled_at: "2026-07-01T00:00:00Z",
  closed_at: null,
  created_at: "2026-06-01T00:00:00Z",
  updated_at: "2026-06-10T00:00:00Z",
  creator: { id: 1, name: "Dr. Admin", email: "admin@acumenus.net" },
  team_members: [],
  annotations_count: 2,
  discussions_count: 3,
  documents_count: 1,
  decisions_count: 0,
};

const mockProfile = {
  patient: {
    id: PATIENT_ID,
    mrn: "MRN-0007",
    first_name: "Jane",
    last_name: "Doe",
    date_of_birth: "1964-04-12",
    sex: "F",
    race: null,
    ethnicity: null,
    deceased_at: null,
  },
  conditions: [
    {
      id: 1,
      domain: "condition",
      concept_name: "Malignant neoplasm of colon",
      concept_code: "C18",
      start_date: "2026-05-01",
      end_date: null,
    },
  ],
  medications: [
    {
      id: 2,
      domain: "medication",
      concept_name: "Oxaliplatin",
      concept_code: "RxN-32592",
      start_date: "2026-05-10",
      end_date: null,
    },
  ],
  procedures: [],
  measurements: [
    {
      id: 3,
      domain: "measurement",
      concept_name: "CEA",
      concept_code: "2039-6",
      start_date: "2026-05-02",
      end_date: null,
      value_numeric: 8.4,
      unit: "ng/mL",
    },
  ],
  observations: [],
  visits: [],
  notes: [],
  imaging: [],
  genomics: [],
  observation_periods: [
    { id: 1, start_date: "2020-01-01", end_date: "2026-06-01", period_type: "EHR" },
  ],
};

const mockStats = {
  conditions: 1,
  medications: 1,
  procedures: 0,
  measurements: 1,
  observations: 0,
  visits: 0,
  notes: 0,
  imaging: 0,
  genomics: 0,
};

function mockCaseEndpoints(): void {
  server.use(
    http.get(`/api/cases/${CASE_ID}`, () =>
      HttpResponse.json({ success: true, data: mockCase }),
    ),
    http.get(`/api/patients/${PATIENT_ID}/profile`, () =>
      HttpResponse.json({ success: true, data: mockProfile }),
    ),
    http.get(`/api/patients/${PATIENT_ID}/stats`, () =>
      HttpResponse.json({ success: true, data: mockStats }),
    ),
    // Briefing (default overview view) and panel fetch collaboration data.
    http.get(`/api/patients/${PATIENT_ID}/collaboration`, () =>
      HttpResponse.json({
        success: true,
        data: { threads: [], tasks: [], flags: [], decisions: [] },
      }),
    ),
  );
}

function renderCaseDetail() {
  return renderWithProviders(
    <Routes>
      <Route path="/cases/:id" element={<CaseDetailPage />} />
    </Routes>,
    { initialRoute: `/cases/${CASE_ID}` },
  );
}

describe("CaseDetailPage", () => {
  it("does not combine a case with another person's chart", async () => {
    mockCaseEndpoints();
    server.use(http.get(`/api/cases/${CASE_ID}`, () => HttpResponse.json({
      data: { ...mockCase, patient: { ...mockCase.patient, id: PATIENT_ID + 1 } },
    })));
    renderCaseDetail();
    expect(await screen.findByText(/unable to load this case/i)).toBeVisible();
    expect(screen.queryByText(mockCase.title)).not.toBeInTheDocument();
    expect(screen.queryByRole("tablist", { name: "Case" })).not.toBeInTheDocument();
  });

  it("renders the case header with title and status/specialty/urgency badges", async () => {
    mockCaseEndpoints();
    renderCaseDetail();

    expect(
      await screen.findByRole("heading", { name: "Stage III Colorectal Tumor Board" }),
    ).toBeInTheDocument();

    expect(screen.getByText("Active")).toBeInTheDocument();
    expect(screen.getByText("Oncology")).toBeInTheDocument();
    expect(screen.getAllByText("Urgent").length).toBeGreaterThan(0);
  });

  it("renders the clinical question, summary, and activity counts", async () => {
    mockCaseEndpoints();
    renderCaseDetail();

    await screen.findByRole("heading", { name: "Stage III Colorectal Tumor Board" });

    expect(
      screen.getByText("Is the patient a candidate for neoadjuvant therapy?"),
    ).toBeInTheDocument();
    expect(
      screen.getByText("62yo with newly diagnosed locally advanced colorectal carcinoma."),
    ).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: /discussion\s*3/i })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: /documents\s*1/i })).toBeInTheDocument();
  });

  it("renders every tab", async () => {
    mockCaseEndpoints();
    renderCaseDetail();

    await screen.findByRole("heading", { name: "Stage III Colorectal Tumor Board" });

    const tablist = screen.getByRole("tablist");
    expect(tablist).toBeInTheDocument();
    for (const label of ["Overview", "Discussion", "Decisions", "Documents", "Annotations", "Team"]) {
      expect(screen.getByRole("tab", { name: new RegExp(label) })).toBeInTheDocument();
    }
  });

  it("renders the populated patient overview with the embedded record", async () => {
    mockCaseEndpoints();
    renderCaseDetail();

    await screen.findByRole("heading", { name: "Stage III Colorectal Tumor Board" });

    // The record itself belongs to patient-profile; here it only has to be embedded.
    expect(await screen.findByRole("navigation", { name: "Record views" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Jane Doe" })).toHaveAttribute("href", `/profiles/${PATIENT_ID}`);
  });

  it("renders a not-found state when the case does not exist", async () => {
    server.use(
      http.get(`/api/cases/${CASE_ID}`, () =>
        HttpResponse.json({ message: "Not found" }, { status: 404 }),
      ),
    );
    renderCaseDetail();

    expect(await screen.findByText("Case not found")).toBeInTheDocument();
  });

  it("supports W10 board template inputs, PUT structured_data with meta.warnings, POST transition (including 409/422), annotations, and DecisionCapture session_id picker", async () => {
    const user = userEvent.setup();
    let currentState = "heart_team_review";
    let currentStructured: Record<string, string | null> = {
      referral_question: "Severe AS review",
      nyha_class: "III",
      aortic_valve_area_cm2: "0.7",
      lvef_percent: null,
    };
    let lastPutBody: unknown = null;
    let lastTransitionBody: unknown = null;
    let lastDecisionBody: unknown = null;
    let storedDecisions: Array<Record<string, unknown>> = [];
    let caseGets = 0;

    const cardiacTemplate = {
      id: 10,
      slug: "cardiac-heart-team-tavr",
      name: "Cardiac Heart Team / TAVR (research demo)",
      specialty: "surgical",
      case_type: "surgical_review",
      description: "Synthetic research demo: risk inputs are entered by clinicians and are not scored.",
      time_model: "episode_of_care",
      data_schema: [
        { key: "referral_question", label: "Referral question", type: "string", required: true },
        { key: "nyha_class", label: "NYHA class (I / II / III / IV)", type: "string", required: false, options: ["I", "II", "III", "IV"] },
        { key: "aortic_valve_area_cm2", label: "Aortic valve area (cm²)", type: "number", required: false },
        { key: "lvef_percent", label: "LVEF (%)", type: "number", required: false },
      ],
      candidacy_rubric: null,
      decision_types: ["treatment_recommendation"],
      agenda: [],
      state_machine: null,
      is_active: true,
    };

    server.use(
      http.get(`/api/cases/${CASE_ID}`, () => {
        caseGets += 1;
        return HttpResponse.json({
          success: true,
          data: {
            ...mockCase,
            title: "Heart Team review: aortic stenosis (synthetic)",
            specialty: "surgical",
            case_type: "surgical_review",
            template_id: 10,
            template: cardiacTemplate,
            state: currentState,
            structured_data: currentStructured,
            can_update: true,
            allowed_transitions:
              currentState === "heart_team_review"
                ? ["procedure_planning", "optimization"]
                : ["procedure"],
            agenda_sessions: [
              { id: 88, title: "Cardiac Heart Team (synthetic)", status: "scheduled" },
            ],
            annotations: [
              {
                id: 501,
                case_id: CASE_ID,
                user_id: 1,
                domain: "imaging",
                record_ref: null,
                content: "Echo shows calcified trileaflet aortic valve.",
                anchored_to: null,
                created_at: "2026-06-05T12:00:00Z",
                user: { id: 1, name: "Dr. Imaging" },
              },
            ],
          },
        });
      }),
      http.get(`/api/patients/${PATIENT_ID}/profile`, () =>
        HttpResponse.json({ success: true, data: mockProfile }),
      ),
      http.get(`/api/patients/${PATIENT_ID}/stats`, () =>
        HttpResponse.json({ success: true, data: mockStats }),
      ),
      http.get(`/api/patients/${PATIENT_ID}/collaboration`, () =>
        HttpResponse.json({
          success: true,
          data: { threads: [], tasks: [], flags: [], decisions: [] },
        }),
      ),
      http.put(`/api/cases/${CASE_ID}`, async ({ request }) => {
        lastPutBody = await request.json();
        currentStructured = (lastPutBody as { structured_data: Record<string, string | null> })
          .structured_data;
        return HttpResponse.json({
          success: true,
          data: { ...mockCase, structured_data: currentStructured },
          meta: { warnings: ["lvef_percent left blank"] },
        });
      }),
      http.post(`/api/cases/${CASE_ID}/transition`, async ({ request }) => {
        lastTransitionBody = await request.json();
        const { to } = lastTransitionBody as { from: string; to: string };
        if (to === "optimization") {
          return HttpResponse.json(
            { message: "The case was moved by someone else. Reload it." },
            { status: 409 },
          );
        }
        currentState = to;
        return HttpResponse.json({
          success: true,
          data: { ...mockCase, state: currentState },
        });
      }),
      http.get(`/api/cases/${CASE_ID}/decisions`, () =>
        HttpResponse.json({
          success: true,
          data: storedDecisions,
          meta: { total: storedDecisions.length, page: 1, per_page: 20, last_page: 1 },
        }),
      ),
      http.post(`/api/cases/${CASE_ID}/decisions`, async ({ request }) => {
        lastDecisionBody = await request.json();
        const body = lastDecisionBody as {
          session_id?: number;
          recommendation: string;
          board_review?: Record<string, unknown>;
        };
        const created = {
          id: 77,
          case_id: CASE_ID,
          session_id: body.session_id ?? null,
          proposed_by: 1,
          decision_type: "treatment_recommendation",
          recommendation: body.recommendation,
          rationale: null,
          guideline_reference: null,
          board_review: body.board_review ?? null,
          status: "proposed",
          finalized_at: null,
          urgency: "routine",
          created_at: "2026-06-10T00:00:00Z",
        };
        storedDecisions = [created];
        return HttpResponse.json({ success: true, data: created }, { status: 201 });
      }),
    );

    server.use(http.get("/api/case-templates/cardiac-heart-team-tavr", () => HttpResponse.json({ success: true, data: cardiacTemplate })));
    renderCaseDetail();

    // Renders board-specific fields, stage, and annotations
    expect(await screen.findByText("Cardiac Heart Team / TAVR (research demo)")).toBeInTheDocument();
    expect(screen.getByTestId("case-stage-badge")).toHaveTextContent(/heart team review/i);
    expect(screen.getByText("Severe AS review")).toBeInTheDocument();

    // Inline correction via PUT /cases/{id} sends whole string/null map and surfaces meta.warnings
    await user.click(screen.getByRole("button", { name: /edit inputs/i }));
    const avaEdit = screen.getByLabelText(/aortic valve area/i);
    fireEvent.change(avaEdit, { target: { value: "0.8" } });
    await user.click(screen.getByRole("button", { name: /save inputs/i }));

    await waitFor(() => {
      expect(screen.getByTestId("case-save-warnings")).toHaveTextContent(/lvef_percent left blank/i);
    });
    expect(lastPutBody).toEqual({
      structured_data: {
        referral_question: "Severe AS review",
        nyha_class: "III",
        aortic_valve_area_cm2: "0.8",
        lvef_percent: null,
      },
    });

    // 409 stale transition surfaces alert and triggers refresh
    const getsBefore409 = caseGets;
    fireEvent.change(screen.getByLabelText(/next stage/i), { target: { value: "optimization" } });
    await user.click(screen.getByRole("button", { name: /change stage/i }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/moved by someone else/i);
    await waitFor(() => expect(caseGets).toBeGreaterThan(getsBefore409));

    // Valid transition sends { from, to } and refreshes case stage
    fireEvent.change(screen.getByLabelText(/next stage/i), { target: { value: "procedure_planning" } });
    await user.click(screen.getByRole("button", { name: /change stage/i }));
    expect(lastTransitionBody).toEqual({
      from: "heart_team_review",
      to: "procedure_planning",
    });
    await waitFor(() => {
      expect(screen.getByTestId("case-stage-badge")).toHaveTextContent(/procedure planning/i);
    });

    // Decisions tab optional session picker + Heart Team review sends session_id and board_review
    await user.click(screen.getByRole("tab", { name: /decisions/i }));
    await user.click(await screen.findByRole("button", { name: /propose decision/i }));
    const sessionSelect = screen.getByLabelText(/session \(optional\)/i);
    fireEvent.change(sessionSelect, { target: { value: "88" } });
    fireEvent.change(screen.getByLabelText("Recommendation"), {
      target: { value: "Proceed with TAVR evaluation" },
    });
    // Optional Heart Team review fields on cardiac-heart-team-tavr board
    fireEvent.change(screen.getByLabelText("Candidacy"), { target: { value: "candidate" } });
    fireEvent.change(screen.getByLabelText(/optimization plan/i), {
      target: { value: "Optimize volume status pre-procedure" },
    });
    fireEvent.change(screen.getByLabelText(/procedural plan/i), {
      target: { value: "Transfemoral approach planned" },
    });
    fireEvent.change(screen.getByLabelText(/follow-up plan/i), {
      target: { value: "30-day echo and clinic visit" },
    });
    await user.click(screen.getByRole("button", { name: /^propose$/i }));

    await waitFor(() => {
      expect(lastDecisionBody).toEqual(
        expect.objectContaining({
          case_id: CASE_ID,
          session_id: 88,
          recommendation: "Proceed with TAVR evaluation",
          board_review: {
            candidacy: "candidate",
            optimization_plan: "Optimize volume status pre-procedure",
            procedural_plan: "Transfemoral approach planned",
            follow_up_plan: "30-day echo and clinic visit",
          },
        }),
      );
    });

    // Stored board_review values render on the decision card
    const cardReview = await screen.findByTestId("decision-board-review-77");
    expect(cardReview).toHaveTextContent(/candidacy: candidate/i);
    expect(cardReview).toHaveTextContent(/optimize volume status pre-procedure/i);
    expect(cardReview).toHaveTextContent(/transfemoral approach planned/i);
    expect(cardReview).toHaveTextContent(/30-day echo and clinic visit/i);
  });

  it("omits Heart Team review section and never submits board_review on non-cardiac boards", async () => {
    const user = userEvent.setup();
    let postedBody: Record<string, unknown> | null = null;
    mockCaseEndpoints();
    server.use(
      http.get(`/api/cases/${CASE_ID}/decisions`, () =>
        HttpResponse.json({
          success: true,
          data: [],
          meta: { total: 0, page: 1, per_page: 20, last_page: 1 },
        }),
      ),
      http.post(`/api/cases/${CASE_ID}/decisions`, async ({ request }) => {
        postedBody = (await request.json()) as Record<string, unknown>;
        return HttpResponse.json(
          {
            success: true,
            data: {
              id: 81,
              case_id: CASE_ID,
              session_id: null,
              proposed_by: 1,
              decision_type: "treatment_recommendation",
              recommendation: "Standard oncology plan",
              rationale: null,
              guideline_reference: null,
              status: "proposed",
              finalized_at: null,
              urgency: "routine",
              created_at: "2026-06-10T00:00:00Z",
            },
          },
          { status: 201 },
        );
      }),
    );

    renderCaseDetail();
    await screen.findByRole("heading", { name: "Stage III Colorectal Tumor Board" });
    await user.click(screen.getByRole("tab", { name: /decisions/i }));
    await user.click(await screen.findByRole("button", { name: /propose decision/i }));

    expect(screen.queryByLabelText("Candidacy")).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Recommendation"), {
      target: { value: "Standard oncology plan" },
    });
    await user.click(screen.getByRole("button", { name: /^propose$/i }));

    await waitFor(() => expect(postedBody).not.toBeNull());
    expect(postedBody).not.toHaveProperty("board_review");
  });
});
