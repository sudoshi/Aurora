import { describe, it, expect, afterEach, beforeEach } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { server } from "@/test/mocks/server";
import { renderWithProviders, resetStores } from "@/test/utils";
import { createMockUser } from "@/test/factories";
import { useAuthStore } from "@/stores/authStore";
import { Routes, Route } from "react-router-dom";
import { SimilarPatientsTab } from "../SimilarPatientsTab";
import { OutcomeAssessmentModal } from "../OutcomeAssessmentModal";
import PatientProfilePage from "@/features/patient-profile/pages/PatientProfilePage";

beforeEach(() => {
  server.use(
    http.get("/api/fingerprint/patients/:id/outcome", ({ params }) =>
      HttpResponse.json({ success: true, data: { patient_id: Number(params.id), has_outcome: false } }),
    ),
  );
});

afterEach(() => {
  resetStores();
  server.resetHandlers();
});

function signInWithPermissions(permissions: string[], roles: string[] = ["clinical-reviewer"]) {
  useAuthStore.getState().setAuth(
    "test-token",
    createMockUser({
      id: 1,
      name: "Dr. Clinician",
      roles,
      permissions,
    }),
  );
}

describe("SimilarPatientsTab & FingerprintBanner contract", () => {
  it("keeps misidentified matches and outcomes out of the active record", async () => {
    signInWithPermissions(["fingerprint.view", "fingerprint.search", "fingerprint.assess"]);
    server.use(
      http.get("/api/fingerprint/weights", () => HttpResponse.json({ data: [] })),
      http.get("/api/fingerprint/patients/12", () => HttpResponse.json({
        data: { patient_id: 12, has_fingerprint: true, dimensions: { clinical: true } },
      })),
      http.get("/api/fingerprint/patients/12/outcome", () => HttpResponse.json({
        data: { patient_id: 13, has_outcome: false },
      })),
      http.post("/api/fingerprint/search", () => HttpResponse.json({
        data: { meta: { query_patient_id: 12 }, results: [{ patient_id: 25, patient: { id: 26 } }] },
      })),
    );
    renderWithProviders(<SimilarPatientsTab patientId={12} />);
    expect(await screen.findByText(/Unable to run similar-patient search/)).toBeVisible();
    expect(await screen.findByText("Unable to load the outcome.")).toBeVisible();
    expect(screen.queryByRole("button", { name: "Assess outcome" })).not.toBeInTheDocument();
    expect(screen.queryByRole("list", { name: "Similar patients" })).not.toBeInTheDocument();
  });

  it("handles has_fingerprint=false without crashing on omitted confidence/encoded_at, renders record-only disclaimer, and encodes via full envelope", async () => {
    const user = userEvent.setup();
    let encoded = false;

    signInWithPermissions(["fingerprint.view", "fingerprint.search", "fingerprint.encode"]);

    server.use(
      http.get("/api/fingerprint/weights", () =>
        HttpResponse.json({ success: true, data: [] }),
      ),
      http.get("/api/fingerprint/patients/12", () => {
        if (!encoded) {
          return HttpResponse.json({
            success: true,
            data: {
              patient_id: 12,
              has_fingerprint: false,
              dimensions: { genomic: false, volumetric: false, clinical: false },
            },
          });
        }
        return HttpResponse.json({
          success: true,
          data: {
            patient_id: 12,
            has_fingerprint: true,
            encoder_version: "structured-v3",
            dimensions: { genomic: true, volumetric: false, clinical: true },
            confidence: { genomic: 0.8, volumetric: null, clinical: 0.9 },
            encoded_at: {
              genomic: "2026-12-29T12:00:00Z",
              volumetric: null,
              clinical: "2026-12-29T12:00:00Z",
            },
            dimension_count: 2,
          },
        });
      }),
      http.post("/api/fingerprint/patients/12/encode", () => {
        encoded = true;
        return HttpResponse.json({
          success: true,
          data: {
            patient_id: 12,
            has_fingerprint: true,
            encoder_version: "structured-v3",
            dimensions: { genomic: true, volumetric: false, clinical: true },
            confidence: { genomic: 0.8, volumetric: null, clinical: 0.9 },
            encoded_at: {
              genomic: "2026-12-29T12:00:00Z",
              volumetric: null,
              clinical: "2026-12-29T12:00:00Z",
            },
            dimension_count: 2,
          },
        });
      }),
      http.post("/api/fingerprint/search", () =>
        HttpResponse.json({
          success: true,
          data: {
            results: [
              {
                patient_id: 25,
                composite_score: 0.84,
                genomic_similarity: 0.8,
                volumetric_similarity: null,
                clinical_similarity: 0.88,
                dimensions_matched: ["genomic", "clinical"],
                explanation: "Shared structured clinical and genomic counts.",
                patient: {
                  id: 25,
                  mrn: "SYN-0025",
                  first_name: "Alex",
                  last_name: "Morgan",
                  sex: "F",
                  date_of_birth: "1970-01-01",
                  primary_conditions: ["Aortic stenosis"],
                },
                outcome: null,
              },
            ],
            meta: {
              query_patient_id: 12,
              weights_used: { genomic: 0.5, volumetric: 0, clinical: 0.5 },
              weights_customized: false,
              dimensions_available: [true, false, true],
              result_count: 1,
            },
          },
        }),
      ),
    );

    renderWithProviders(<SimilarPatientsTab patientId={12} />);

    // Clear record-characteristics disclaimer (not clinical equivalence/guidance)
    expect(screen.getByRole("note")).toHaveTextContent(
      /available structured record characteristics.*do not represent clinical equivalence/i,
    );

    // Unencoded setup state shown cleanly with Encode button
    expect(await screen.findByTestId("fingerprint-setup-state")).toHaveTextContent(
      /no patient fingerprint encoded yet/i,
    );

    await user.click(screen.getByRole("button", { name: /^encode$/i }));

    // Full envelope updates banner with structured-v3 badge and search results render
    expect(await screen.findByTestId("fingerprint-encoder-version")).toHaveTextContent(
      /structured record features \(structured-v3\)/i,
    );
    expect(await screen.findByText("Morgan, Alex")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Morgan, Alex" })).toHaveAccessibleDescription(/MRN SYN-0025/);
    expect(screen.getByText("84%")).toBeInTheDocument();
    expect(screen.getByText(/compared across 2\/3 dimensions/i)).toBeInTheDocument();
    expect(
      screen.getByText(/no clinician-assessed outcomes are recorded/i),
    ).toBeInTheDocument();
  });

  it("surfaces 200 search response with results=[] and meta.error as a clear setup state", async () => {
    signInWithPermissions(["fingerprint.view", "fingerprint.search"]);

    server.use(
      http.get("/api/fingerprint/weights", () =>
        HttpResponse.json({ success: true, data: [] }),
      ),
      http.get("/api/fingerprint/patients/15", () =>
        HttpResponse.json({
          success: true,
          data: {
            patient_id: 15,
            has_fingerprint: true,
            encoder_version: "structured-v3",
            dimensions: { genomic: false, volumetric: false, clinical: false },
            confidence: { genomic: null, volumetric: null, clinical: null },
            encoded_at: { genomic: null, volumetric: null, clinical: null },
            dimension_count: 0,
          },
        }),
      ),
      http.post("/api/fingerprint/search", () =>
        HttpResponse.json({
          success: true,
          data: {
            results: [],
            meta: { error: "Patient has no fingerprint data" },
          },
        }),
      ),
    );

    renderWithProviders(<SimilarPatientsTab patientId={15} />);

    expect(
      await screen.findByTestId("fingerprint-meta-error-state"),
    ).toHaveTextContent(/patient has no fingerprint data/i);
  });

  it("surfaces clear 422 missing-inputs and 503 encoder-unavailable errors on encode, and hides unauthorized actions", async () => {
    const user = userEvent.setup();

    // Viewer/observer without fingerprint.view: zero GET /fingerprint/* reads issued
    let fingerprintRequests = 0;
    signInWithPermissions([], ["observer"]);
    server.use(
      http.get("/api/fingerprint/*", () => {
        fingerprintRequests += 1;
        return HttpResponse.json({ message: "Forbidden" }, { status: 403 });
      }),
      http.post("/api/fingerprint/*", () => {
        fingerprintRequests += 1;
        return HttpResponse.json({ message: "Forbidden" }, { status: 403 });
      }),
    );

    const { unmount } = renderWithProviders(<SimilarPatientsTab patientId={19} />);
    expect(screen.getByRole("status")).toHaveTextContent(/fingerprint view permission/i);
    expect(screen.queryByRole("button", { name: /encode/i })).not.toBeInTheDocument();
    expect(fingerprintRequests).toBe(0);
    unmount();

    // Clinician with view + encode permission sees 422 then 503 clear messages
    signInWithPermissions(["fingerprint.view", "fingerprint.encode"]);
    let attempt = 0;
    server.use(
      http.get("/api/fingerprint/patients/19", () =>
        HttpResponse.json({
          success: true,
          data: {
            patient_id: 19,
            has_fingerprint: false,
            dimensions: { genomic: false, volumetric: false, clinical: false },
          },
        }),
      ),
      http.get("/api/fingerprint/patients/19/outcome", () =>
        HttpResponse.json({ success: true, data: { patient_id: 19, has_outcome: false } }),
      ),
      http.post("/api/fingerprint/patients/19/encode", () => {
        attempt += 1;
        if (attempt === 1) {
          return HttpResponse.json(
            { message: "Patient has no usable structured clinical, genomic, or imaging inputs." },
            { status: 422 },
          );
        }
        return HttpResponse.json(
          { message: "Fingerprint encoder service is unavailable." },
          { status: 503 },
        );
      }),
    );

    renderWithProviders(<SimilarPatientsTab patientId={19} />);
    const encodeBtn = await screen.findByRole("button", { name: /^encode$/i });

    await user.click(encodeBtn);
    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent(/no usable structured/i);
    });

    await user.click(encodeBtn);
    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent(/unavailable/i);
    });
  });

  it("hides Similar Patients tab on PatientProfilePage without fingerprint.view, skips search when fingerprint GET fails, and gates OutcomeAssessmentModal on fingerprint.assess", async () => {
    let searchCalls = 0;

    // 1. Observer on PatientProfilePage does not see Similar Patients tab
    signInWithPermissions([], ["observer"]);
    server.use(
      http.get("/api/patients/21/profile", () =>
        HttpResponse.json({
          success: true,
          data: {
            patient: {
              id: 21,
              mrn: "SYN-0021",
              first_name: "Sam",
              last_name: "Lee",
              date_of_birth: "1980-01-01",
              sex: "M",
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
            notes: [],
            imaging: [],
            genomics: [],
            observation_periods: [],
          },
        }),
      ),
      http.get("/api/patients/21/stats", () =>
        HttpResponse.json({ success: true, data: {} }),
      ),
      http.get("/api/patients/21/collaboration", () =>
        HttpResponse.json({
          success: true,
          data: { threads: [], tasks: [], flags: [], decisions: [] },
        }),
      ),
    );

    const { unmount: u1 } = renderWithProviders(
      <Routes>
        <Route path="/profiles/:personId" element={<PatientProfilePage />} />
      </Routes>,
      { initialRoute: "/profiles/21" },
    );
    expect(
      await screen.findByRole("heading", { level: 1, name: "Sam Lee" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /similar patients/i })).not.toBeInTheDocument();
    u1();

    // 2. Failed GET /fingerprint/patients/{id} does not trigger POST /fingerprint/search
    signInWithPermissions(["fingerprint.view", "fingerprint.search"]);
    server.use(
      http.get("/api/fingerprint/patients/21", () =>
        HttpResponse.json({ message: "Server error" }, { status: 500 }),
      ),
      http.post("/api/fingerprint/search", () => {
        searchCalls += 1;
        return HttpResponse.json({ success: true, data: { results: [], meta: {} } });
      }),
    );

    const { unmount: u2 } = renderWithProviders(<SimilarPatientsTab patientId={21} />);
    expect(await screen.findByRole("alert")).toHaveTextContent(
      /unable to load patient fingerprint status/i,
    );
    expect(searchCalls).toBe(0);
    u2();

    // 3. OutcomeAssessmentModal renders nothing without fingerprint.assess, renders form with fingerprint.assess
    signInWithPermissions(["fingerprint.view"]);
    const { unmount: u3 } = renderWithProviders(
      <OutcomeAssessmentModal open onClose={() => {}} patientId={21} />,
    );
    expect(screen.queryByRole("button", { name: /save assessment/i })).not.toBeInTheDocument();
    u3();

    signInWithPermissions(["fingerprint.view", "fingerprint.assess"]);
    renderWithProviders(
      <OutcomeAssessmentModal open onClose={() => {}} patientId={21} />,
    );
    expect(screen.getByRole("button", { name: /save assessment/i })).toBeInTheDocument();
  });
});
