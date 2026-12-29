import { describe, it, expect, afterEach, vi } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse, delay } from "msw";
import { server } from "@/test/mocks/server";
import { renderWithProviders, resetStores } from "@/test/utils";
import { GenomicBriefing } from "../GenomicBriefing";
import type { GenomicBriefingRequest } from "../../types";

const briefingDataWithVariants: GenomicBriefingRequest = {
  patient_id: 100,
  variants: [
    {
      gene: "BRCA1",
      variant: "p.Gln1756fs",
      classification: "pathogenic/likely_pathogenic",
      evidence_level: "1A",
      therapies: ["Olaparib"],
    },
  ],
  drug_exposures: [],
  interactions: [],
  total_variant_count: 125,
};

const briefingDataEmpty: GenomicBriefingRequest = {
  patient_id: 100,
  variants: [],
  drug_exposures: [],
  interactions: [],
  total_variant_count: 0,
};

describe("GenomicBriefing", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    resetStores();
    server.resetHandlers();
  });

  it("shows empty state and disables button when no pathogenic/likely pathogenic variants", () => {
    renderWithProviders(
      <GenomicBriefing briefingData={briefingDataEmpty} />,
    );
    expect(
      screen.getByText(/no recorded pathogenic or likely pathogenic variants available/i),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /generate briefing/i })).toBeDisabled();
  });

  it("does not fire LLM request automatically on mount and requests via /api/ai/decision-support/genomic-briefing on explicit click", async () => {
    const user = userEvent.setup();
    let callCount = 0;
    let postedBody: unknown = null;

    server.use(
      http.post("/api/ai/decision-support/genomic-briefing", async ({ request }) => {
        callCount += 1;
        postedBody = await request.json();
        await delay(50);
        return HttpResponse.json({
          briefing: "Patient has recorded BRCA1 frameshift classification.",
          generated_at: "2026-03-25T12:00:00Z",
          variant_count: 125,
          actionable_count: 1,
        });
      }),
    );

    renderWithProviders(
      <GenomicBriefing briefingData={briefingDataWithVariants} />,
    );

    // Zero automatic requests on mount
    expect(callCount).toBe(0);

    await user.click(screen.getByRole("button", { name: /generate briefing/i }));

    await waitFor(() => {
      expect(
        screen.getByText(/Patient has recorded BRCA1 frameshift classification/),
      ).toBeInTheDocument();
    });
    expect(callCount).toBe(1);
    expect(postedBody).toEqual(briefingDataWithVariants);
  });

  it("renders error state with retry button when server returns error", async () => {
    const user = userEvent.setup();
    server.use(
      http.post("/api/ai/decision-support/genomic-briefing", () => {
        return HttpResponse.json({
          briefing: "",
          generated_at: "",
          variant_count: 0,
          actionable_count: 0,
          error: "Service unavailable",
        });
      }),
    );

    renderWithProviders(
      <GenomicBriefing briefingData={briefingDataWithVariants} />,
    );

    await user.click(screen.getByRole("button", { name: /generate briefing/i }));

    await waitFor(() => {
      expect(screen.getByText("Service unavailable")).toBeInTheDocument();
    });
    expect(screen.getByText("Retry")).toBeInTheDocument();
  });

  it("disables briefing with explanation in synthetic preview mode and when disabledReason is supplied", () => {
    vi.stubEnv("VITE_SYNTHETIC_BETA", "true");
    const { unmount } = renderWithProviders(
      <GenomicBriefing briefingData={briefingDataWithVariants} />,
    );
    expect(screen.getByRole("button", { name: /generate briefing/i })).toBeDisabled();
    expect(screen.getByText(/disabled in the synthetic preview environment/i)).toBeInTheDocument();
    unmount();

    vi.stubEnv("VITE_SYNTHETIC_BETA", "");
    renderWithProviders(
      <GenomicBriefing
        briefingData={briefingDataWithVariants}
        disabledReason="Briefing is disabled while P/LP list is truncated."
      />,
    );
    expect(screen.getByRole("button", { name: /generate briefing/i })).toBeDisabled();
    expect(screen.getByText(/briefing is disabled while p\/lp list is truncated/i)).toBeInTheDocument();
  });
});
