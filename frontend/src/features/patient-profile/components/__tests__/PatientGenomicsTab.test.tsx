import { describe, it, expect, afterEach, vi } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { server } from "@/test/mocks/server";
import { renderWithProviders, resetStores } from "@/test/utils";
import { createMockVariant } from "@/test/factories";
import PatientGenomicsTab from "../PatientGenomicsTab";
import type { GenomicBriefingRequest } from "@/features/genomics/types";

vi.mock("@/features/patient-profile/components/InlineActionMenu", () => ({
  InlineActionMenu: () => null,
}));

vi.mock("@/features/genomics/components/TreatmentTimeline", () => ({
  TreatmentTimeline: () => <div data-testid="treatment-timeline" />,
}));

vi.mock("@/features/genomics/components/VariantExpandedRow", () => ({
  VariantExpandedRow: () => <div data-testid="expanded-row" />,
}));

afterEach(() => {
  vi.unstubAllEnvs();
  resetStores();
  server.resetHandlers();
});

describe("PatientGenomicsTab W6 variant-summary & guarded briefing", () => {
  it("loads older classified variant outside first 100 via /variant-summary, preserves pagination, handles blank/mixed significance, and sends exact normalized classification on explicit briefing click", async () => {
    const user = userEvent.setup();
    let perPage100Requested = false;
    let briefingCalls = 0;
    let briefingPayload: GenomicBriefingRequest | null = null;

    const olderPathogenicVariant = createMockVariant({
      id: 249,
      gene_symbol: "BRCA2",
      variant: "c.5946delT",
      hgvs_p: null,
      hgvs_c: null,
      clinvar_significance: "Pathogenic / Likely pathogenic",
      created_at: "2024-01-10T00:00:00Z",
    });

    server.use(
      http.get("/api/genomics/patients/42/variant-summary", () =>
        HttpResponse.json({
          success: true,
          data: {
            total_variant_count: 250,
            pathogenic_count: 1,
            uncertain_count: 1,
            unclassified_count: 148,
            other_count: 100,
            pathogenic: [olderPathogenicVariant],
            uncertain: [
              createMockVariant({
                id: 250,
                gene_symbol: "ATM",
                variant: "p.S49C",
                hgvs_p: null,
                clinvar_significance: "VUS",
              }),
            ],
            pathogenic_truncated: false,
            uncertain_truncated: false,
          },
        }),
      ),
      http.get("/api/genomics/variants", ({ request }) => {
        const params = new URL(request.url).searchParams;
        if (params.get("per_page") === "100") {
          perPage100Requested = true;
        }
        return HttpResponse.json({
          data: [
            createMockVariant({
              id: 1,
              gene_symbol: "TP53",
              variant: "c.100G>A",
              hgvs_p: null,
              clinvar_significance: "Conflicting interpretations of pathogenicity",
            }),
            createMockVariant({
              id: 2,
              gene_symbol: "KRAS",
              variant: "c.200C>T",
              hgvs_p: null,
              clinvar_significance: "Likely risk allele",
            }),
            createMockVariant({
              id: 3,
              gene_symbol: "ALK",
              variant: "c.300A>G",
              hgvs_p: null,
              clinvar_significance: "",
            }),
          ],
          meta: { page: 1, per_page: 25, total: 250, last_page: 10 },
        });
      }),
      http.get("/api/radiogenomics/patients/42", () =>
        HttpResponse.json({
          success: true,
          data: {
            patient: { person_id: 42 },
            variants: { all: 250, actionable: 1, vus: 1, other: 248, details: [] },
            drug_exposures: [{ drug_name: "Olaparib", drug_class: "PARP", start_date: "2026-01-01", end_date: null, total_days: 30 }],
            correlations: [],
            recommendations: [],
          },
        }),
      ),
      http.get("/api/genomics/interactions", () =>
        HttpResponse.json({ success: true, data: [] }),
      ),
      http.post("/api/ai/decision-support/genomic-briefing", async ({ request }) => {
        briefingCalls += 1;
        briefingPayload = (await request.json()) as GenomicBriefingRequest;
        return HttpResponse.json({
          briefing: "Advisory summary of recorded BRCA2 variant.",
          generated_at: "2026-12-29T12:00:00Z",
          variant_count: 250,
          actionable_count: 1,
        });
      }),
    );

    renderWithProviders(<PatientGenomicsTab patientId={42} />);

    // Older variant outside first 100 is rendered from /variant-summary using v.variant
    expect(await screen.findByText("BRCA2")).toBeInTheDocument();
    expect(screen.getByText("c.5946delT")).toBeInTheDocument();
    expect(screen.getByText(/recorded classifications \(250 total\)/i)).toBeInTheDocument();
    expect(perPage100Requested).toBe(false);

    // Table shows full pagination and preserves conflicting/likely/blank rows without recategorizing
    expect(await screen.findByText("Page 1 of 10")).toBeInTheDocument();
    expect(
      screen.getByText("Conflicting interpretations of pathogenicity"),
    ).toBeInTheDocument();
    expect(screen.getByText("Likely risk allele")).toBeInTheDocument();

    // Zero automatic LLM calls before explicit clinician click
    expect(briefingCalls).toBe(0);

    // Explicit click sends exact normalized pathogenic/likely_pathogenic + server total_variant_count
    await user.click(screen.getByRole("button", { name: /generate briefing/i }));
    await waitFor(() =>
      expect(screen.getByText(/advisory summary of recorded brca2 variant/i)).toBeInTheDocument(),
    );

    expect(briefingCalls).toBe(1);
    expect(briefingPayload).toMatchObject({
      patient_id: 42,
      total_variant_count: 250,
      variants: [
        expect.objectContaining({
          gene: "BRCA2",
          variant: "c.5946delT",
          classification: "pathogenic/likely_pathogenic",
        }),
      ],
    });
  });

  it("blocks incomplete LLM briefing requests when P/LP list is truncated or supporting queries fail", async () => {
    let briefingCalls = 0;

    server.use(
      http.get("/api/genomics/patients/43/variant-summary", () =>
        HttpResponse.json({
          success: true,
          data: {
            total_variant_count: 500,
            pathogenic_count: 130,
            uncertain_count: 0,
            unclassified_count: 370,
            other_count: 0,
            pathogenic: [
              createMockVariant({ id: 1, gene_symbol: "EGFR", variant: "p.L858R", clinvar_significance: "Pathogenic" }),
            ],
            uncertain: [],
            pathogenic_truncated: true,
            uncertain_truncated: false,
          },
        }),
      ),
      http.get("/api/genomics/variants", () =>
        HttpResponse.json({ data: [], meta: { page: 1, per_page: 25, total: 500, last_page: 20 } }),
      ),
      http.get("/api/radiogenomics/patients/43", () =>
        HttpResponse.json({ success: true, data: { patient: { person_id: 43 }, variants: { all: 500, actionable: 130, vus: 0, other: 370, details: [] }, drug_exposures: [], correlations: [], recommendations: [] } }),
      ),
      http.get("/api/genomics/interactions", () =>
        HttpResponse.json({ success: true, data: [] }),
      ),
      http.post("/api/ai/decision-support/genomic-briefing", () => {
        briefingCalls += 1;
        return HttpResponse.json({ briefing: "should not fire", generated_at: "", variant_count: 0, actionable_count: 0 });
      }),
    );

    const { unmount } = renderWithProviders(<PatientGenomicsTab patientId={43} />);
    expect(await screen.findByText(/showing newest 1 of 130/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /generate briefing/i })).toBeDisabled();
    expect(screen.getByText(/briefing is disabled while the pathogenic/i)).toBeInTheDocument();
    expect(briefingCalls).toBe(0);
    unmount();

    // Supporting query failure also blocks briefing
    server.use(
      http.get("/api/genomics/patients/44/variant-summary", () =>
        HttpResponse.json({
          success: true,
          data: {
            total_variant_count: 10,
            pathogenic_count: 1,
            uncertain_count: 0,
            unclassified_count: 9,
            other_count: 0,
            pathogenic: [
              createMockVariant({ id: 2, gene_symbol: "EGFR", variant: "p.L858R", clinvar_significance: "Pathogenic" }),
            ],
            uncertain: [],
            pathogenic_truncated: false,
            uncertain_truncated: false,
          },
        }),
      ),
      http.get("/api/genomics/variants", () =>
        HttpResponse.json({ data: [], meta: { page: 1, per_page: 25, total: 10, last_page: 1 } }),
      ),
      http.get("/api/radiogenomics/patients/44", () =>
        HttpResponse.json({ message: "Server error" }, { status: 500 }),
      ),
      http.get("/api/genomics/interactions", () =>
        HttpResponse.json({ success: true, data: [] }),
      ),
    );

    renderWithProviders(<PatientGenomicsTab patientId={44} />);
    expect(await screen.findByText(/briefing is disabled because supporting/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /generate briefing/i })).toBeDisabled();
    expect(briefingCalls).toBe(0);
  });
});
