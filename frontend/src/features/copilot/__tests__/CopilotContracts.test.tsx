import { describe, it, expect, afterEach } from "vitest";
import { screen, waitFor, fireEvent } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { server } from "@/test/mocks/server";
import { renderWithProviders, resetStores } from "@/test/utils";
import CopilotPage from "../pages/CopilotPage";
import {
  matchTrials,
  checkGuidelines,
  checkDrugInteractions,
  interpretVariant,
  calculatePrognosticScores,
} from "../api/decisionSupportApi";
import type { PatientContext } from "../types/decision-support";

afterEach(() => {
  resetStores();
  server.resetHandlers();
});

const CTX: PatientContext = {
  patient_id: 1,
  conditions: ["Stage III NSCLC"],
  medications: ["Carboplatin", "Paclitaxel"],
  sex: "F",
};

describe("Copilot FastAPI decision_support.py contract alignment", () => {
  it("hits exact 5 FastAPI routes and handles degraded (no-model) responses", async () => {
    const called: Array<{ path: string; body: unknown }> = [];

    server.use(
      http.post("/api/ai/decision-support/trial-match", async ({ request }) => {
        called.push({ path: "/trial-match", body: await request.json() });
        return HttpResponse.json({
          patient_id: 1,
          suggestions: [],
          error: "Trial matching service unavailable: ConnectError",
          evidence_grade: "llm_advisory",
          disclaimer: "AI-generated advisory output.",
          ai_status: "degraded",
        });
      }),
      http.post("/api/ai/decision-support/guidelines", async ({ request }) => {
        called.push({ path: "/guidelines", body: await request.json() });
        return HttpResponse.json({
          result: null,
          error: "Guideline checker service unavailable",
          ai_status: "degraded",
        });
      }),
      http.post("/api/ai/decision-support/drug-interactions", async ({ request }) => {
        called.push({ path: "/drug-interactions", body: await request.json() });
        return HttpResponse.json({
          interactions: [],
          error: "Drug interaction service unavailable",
          ai_status: "degraded",
        });
      }),
      http.post("/api/ai/decision-support/variant-interpret", async ({ request }) => {
        called.push({ path: "/variant-interpret", body: await request.json() });
        return HttpResponse.json({
          interpretation: null,
          error: "Variant interpreter service unavailable",
          ai_status: "degraded",
        });
      }),
      http.post("/api/ai/decision-support/prognosis", async ({ request }) => {
        called.push({ path: "/prognosis", body: await request.json() });
        return HttpResponse.json({
          scores: [],
          error: "Prognostic scorer service unavailable",
          ai_status: "degraded",
        });
      }),
    );

    const t = await matchTrials(CTX);
    expect(t.ai_status).toBe("degraded");
    expect(t.suggestions).toEqual([]);

    const g = await checkGuidelines("Start osimertinib", CTX);
    expect(g.ai_status).toBe("degraded");
    expect(g.result).toBeNull();

    const d = await checkDrugInteractions(CTX.medications, "Osimertinib");
    expect(d.ai_status).toBe("degraded");

    const v = await interpretVariant("EGFR", "p.L858R", "NSCLC");
    expect(v.ai_status).toBe("degraded");
    expect(v.interpretation).toBeNull();

    const p = await calculatePrognosticScores(CTX);
    expect(p.ai_status).toBe("degraded");
    expect(called.find((c) => c.path === "/prognosis")?.body).toEqual({
      patient_data: CTX,
    });
    expect(called.map((c) => c.path)).toEqual([
      "/trial-match",
      "/guidelines",
      "/drug-interactions",
      "/variant-interpret",
      "/prognosis",
    ]);
  });

  it("does not enable advisory actions for a different patient returned by the server", async () => {
    server.use(
      http.get("/api/patients/1/profile", () => HttpResponse.json({
        data: {
          patient: { id: 2, first_name: "Another", last_name: "Person", mrn: "MRN-2", sex: "F" },
          conditions: [], medications: [],
        },
      })),
    );
    renderWithProviders(<CopilotPage />, { initialRoute: "/copilot?patient=1" });
    expect(screen.queryByRole("tablist")).not.toBeInTheDocument();
    expect(await screen.findByRole("alert")).toHaveTextContent("Patient 1 could not be loaded");
    expect(screen.queryByText("Another Person")).not.toBeInTheDocument();
    expect(screen.queryByRole("tablist")).not.toBeInTheDocument();
  });

  it("does not trigger any LLM request on patient load until clinician clicks action, then shows degraded banner", async () => {
    let trialMatchCalls = 0;

    server.use(
      http.get("/api/patients/1/profile", () =>
        HttpResponse.json({
          data: {
            patient: { id: 1, first_name: "Ada", last_name: "Lovelace", mrn: "MRN-1", sex: "F" },
            conditions: [{ concept_name: "Stage III NSCLC" }],
            medications: [{ concept_name: "Carboplatin" }],
          },
        }),
      ),
      http.post("/api/ai/decision-support/trial-match", () => {
        trialMatchCalls += 1;
        return HttpResponse.json({
          patient_id: 1,
          suggestions: [],
          error: "Trial matching service unavailable: ConnectError",
          ai_status: "degraded",
        });
      }),
    );

    renderWithProviders(<CopilotPage />);

    const input = screen.getByRole("combobox");
    fireEvent.change(input, { target: { value: "1" } });
    fireEvent.click(screen.getByRole("button", { name: /load patient/i }));

    await waitFor(() =>
      expect(screen.getByText(/Ada Lovelace/i)).toBeInTheDocument(),
    );

    expect(screen.getByText("MRN MRN-1")).toBeInTheDocument();
    // Loading a chart never invokes a model.
    expect(trialMatchCalls).toBe(0);

    // Explicit click triggers /trial-match and surfaces degraded banner
    fireEvent.click(screen.getByRole("button", { name: /match clinical trials/i }));
    await waitFor(() =>
      expect(screen.getByText(/AI Trial Matching Degraded/i)).toBeInTheDocument(),
    );
    expect(trialMatchCalls).toBe(1);
  });
});
