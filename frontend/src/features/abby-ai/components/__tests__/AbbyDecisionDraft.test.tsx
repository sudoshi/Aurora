import { describe, it, expect, afterEach } from "vitest";
import { screen, waitFor, fireEvent } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { server } from "@/test/mocks/server";
import { renderWithProviders, resetStores } from "@/test/utils";
import { AbbyDecisionDraft } from "../AbbyDecisionDraft";

const MOCK_DRAFT = {
  decision_type: "treatment_recommendation",
  recommendation: "Proceed with BRAF inhibitor therapy",
  rationale: "Patient has BRAF V600E mutation",
  confidence: 0.82,
  guideline_references: ["NCCN"],
  sources: [
    {
      type: "article",
      id: "PMID:100",
      title: "BRAF in melanoma",
      url: "https://pubmed.ncbi.nlm.nih.gov/100/",
    },
  ],
  model: "claude-x",
  evidence_counts: { articles: 1, trials: 0, variants: 0 },
};

afterEach(() => resetStores());

describe("AbbyDecisionDraft", () => {
  it("drafts, renders recommendation + rationale, confidence, source link, and disclaimer", async () => {
    server.use(
      http.post("/api/cases/3/decisions/draft", () =>
        HttpResponse.json({ success: true, data: MOCK_DRAFT }),
      ),
    );

    renderWithProviders(<AbbyDecisionDraft caseId={3} />);

    // "Draft with Abby" button is present initially
    const draftBtn = screen.getByRole("button", { name: /draft with abby/i });
    expect(draftBtn).toBeInTheDocument();

    // Click to trigger draft
    fireEvent.click(draftBtn);

    // Wait for draft content to appear
    await waitFor(() =>
      expect(screen.getByDisplayValue(/Proceed with BRAF inhibitor therapy/i)).toBeInTheDocument(),
    );

    // Rationale rendered
    expect(screen.getByDisplayValue(/BRAF V600E mutation/i)).toBeInTheDocument();

    // Confidence shown as percentage
    expect(screen.getByText("82%")).toBeInTheDocument();

    // Source rendered as external link
    const sourceLink = screen.getByRole("link", { name: /BRAF in melanoma/i });
    expect(sourceLink).toBeInTheDocument();
    expect(sourceLink).toHaveAttribute("href", "https://pubmed.ncbi.nlm.nih.gov/100/");
    expect(sourceLink).toHaveAttribute("target", "_blank");

    // Disclaimer present
    expect(screen.getByText(/review before recording/i)).toBeInTheDocument();
  });

  it("posts with ai_generated:true, ai_model, and ai_sources when 'Confirm & record' is clicked", async () => {
    const capturedBodies: unknown[] = [];

    server.use(
      http.post("/api/cases/3/decisions/draft", () =>
        HttpResponse.json({ success: true, data: MOCK_DRAFT }),
      ),
      http.post("/api/cases/3/decisions", async ({ request }) => {
        capturedBodies.push(await request.json());
        return HttpResponse.json({ success: true, data: { id: 1 } }, { status: 201 });
      }),
    );

    renderWithProviders(<AbbyDecisionDraft caseId={3} />);

    // Trigger draft
    fireEvent.click(screen.getByRole("button", { name: /draft with abby/i }));
    await waitFor(() =>
      expect(screen.getByDisplayValue(/Proceed with BRAF inhibitor therapy/i)).toBeInTheDocument(),
    );

    // Edit recommendation
    const recTextarea = screen.getByDisplayValue(/Proceed with BRAF inhibitor therapy/i);
    fireEvent.change(recTextarea, { target: { value: "Start vemurafenib 960 mg PO BID" } });

    // Confirm button is gated until evidence review is attested
    const confirmBtn = screen.getByRole("button", { name: /confirm & record/i });
    expect(confirmBtn).toBeDisabled();

    fireEvent.click(screen.getByRole("checkbox", { name: /reviewed the ai-drafted recommendation/i }));
    expect(confirmBtn).toBeEnabled();

    // Click confirm
    fireEvent.click(confirmBtn);

    await waitFor(() => expect(capturedBodies.length).toBe(1));

    const body = capturedBodies[0] as Record<string, unknown>;
    expect(body.ai_generated).toBe(true);
    expect(body.ai_model).toBe("claude-x");
    expect(Array.isArray(body.ai_sources)).toBe(true);
    expect((body.ai_sources as unknown[]).length).toBe(1);
    expect(body.recommendation).toBe("Start vemurafenib 960 mg PO BID");
    // Backward compatibility: older draft without draft_id omits draft_id and ai_review
    expect(body).not.toHaveProperty("draft_id");
    expect(body).not.toHaveProperty("ai_review");
  });

  it("submits draft_id and ai_review with 0-based accepted_source_indices and normalized reviewer_confidence", async () => {
    const capturedBodies: unknown[] = [];
    const futureExpiry = new Date(Date.now() + 30 * 60_000).toISOString();

    server.use(
      http.post("/api/cases/3/decisions/draft", () =>
        HttpResponse.json({
          success: true,
          data: {
            ...MOCK_DRAFT,
            draft_id: "11111111-2222-4333-8444-555555555555",
            expires_at: futureExpiry,
            sources: [
              {
                type: "article",
                id: "PMID:100",
                title: "BRAF in melanoma",
                url: "https://pubmed.ncbi.nlm.nih.gov/100/",
              },
              {
                type: "trial",
                id: "NCT:200",
                title: "Phase III combo trial",
                url: "https://clinicaltrials.gov/study/NCT200",
              },
              {
                type: "variant",
                id: "VAR:300",
                title: "BRAF V600E ClinVar",
                url: "https://www.ncbi.nlm.nih.gov/clinvar/300",
              },
            ],
            evidence_counts: { articles: 1, trials: 1, variants: 1 },
          },
        }),
      ),
      http.post("/api/cases/3/decisions", async ({ request }) => {
        capturedBodies.push(await request.json());
        return HttpResponse.json({ success: true, data: { id: 2 } }, { status: 201 });
      }),
    );

    renderWithProviders(<AbbyDecisionDraft caseId={3} />);

    fireEvent.click(screen.getByRole("button", { name: /draft with abby/i }));
    await waitFor(() =>
      expect(screen.getByText("3 of 3 included")).toBeInTheDocument(),
    );

    // Exclude middle source (index 1) -> accepted indices should remain original 0-based [0, 2]
    fireEvent.click(screen.getByRole("checkbox", { name: /include source: phase iii combo trial/i }));
    expect(screen.getByText("2 of 3 included")).toBeInTheDocument();

    // Enter optional reviewer confidence (75% -> 0.75)
    fireEvent.change(screen.getByLabelText(/reviewer confidence/i), {
      target: { value: "75" },
    });

    fireEvent.click(
      screen.getByRole("checkbox", { name: /reviewed the ai-drafted recommendation/i }),
    );
    fireEvent.click(screen.getByRole("button", { name: /confirm & record/i }));

    await waitFor(() => expect(capturedBodies.length).toBe(1));

    const body = capturedBodies[0] as Record<string, unknown>;
    expect(body.draft_id).toBe("11111111-2222-4333-8444-555555555555");
    expect(body.ai_generated).toBe(true);
    expect(body.ai_confidence).toBe(0.82);
    expect((body.ai_sources as Array<{ id: string }>).map((s) => s.id)).toEqual([
      "PMID:100",
      "VAR:300",
    ]);
    expect(body.ai_review).toEqual({
      evidence_reviewed: true,
      accepted_source_indices: [0, 2],
      reviewer_confidence: 0.75,
    });
  });

  it("sends reviewer_confidence: null when left blank and blocks recording when draft is expired", async () => {
    const capturedBodies: unknown[] = [];
    const pastExpiry = new Date(Date.now() - 60_000).toISOString();
    const futureExpiry = new Date(Date.now() + 30 * 60_000).toISOString();
    let call = 0;

    server.use(
      http.post("/api/cases/3/decisions/draft", () => {
        call += 1;
        return HttpResponse.json({
          success: true,
          data: {
            ...MOCK_DRAFT,
            draft_id: `draft-uuid-${call}`,
            expires_at: call === 1 ? pastExpiry : futureExpiry,
          },
        });
      }),
      http.post("/api/cases/3/decisions", async ({ request }) => {
        capturedBodies.push(await request.json());
        return HttpResponse.json({ success: true, data: { id: 3 } }, { status: 201 });
      }),
    );

    renderWithProviders(<AbbyDecisionDraft caseId={3} />);

    // First draft is already expired -> alert shown & Confirm & record disabled even if reviewed
    fireEvent.click(screen.getByRole("button", { name: /draft with abby/i }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/expired/i);

    fireEvent.click(
      screen.getByRole("checkbox", { name: /reviewed the ai-drafted recommendation/i }),
    );
    expect(screen.getByRole("button", { name: /confirm & record/i })).toBeDisabled();

    // Re-draft gets a fresh unexpired draft -> leave reviewer confidence blank -> submits null
    fireEvent.click(screen.getByRole("button", { name: /re-draft/i }));
    await waitFor(() =>
      expect(screen.queryByText(/this draft has expired/i)).not.toBeInTheDocument(),
    );

    fireEvent.click(
      screen.getByRole("checkbox", { name: /reviewed the ai-drafted recommendation/i }),
    );
    fireEvent.click(screen.getByRole("button", { name: /confirm & record/i }));

    await waitFor(() => expect(capturedBodies.length).toBe(1));
    const body = capturedBodies[0] as { ai_review: Record<string, unknown> };
    expect(body.ai_review).toEqual({
      evidence_reviewed: true,
      accepted_source_indices: [0],
      reviewer_confidence: null,
    });
  });
});
