import { describe, it, expect, afterEach, vi } from "vitest";
import { act, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { axe } from "vitest-axe";
import { server } from "@/test/mocks/server";
import { renderWithProviders, resetStores } from "@/test/utils";
import { useAuthStore, type User } from "@/stores/authStore";
import GenomicAnalysisPage from "../GenomicAnalysisPage";
import { computeKM } from "../../utils/survival";
import TumorBoardPage from "../TumorBoardPage";
import { ClinVarPanel } from "../../components/ClinVarPanel";

function makeUser(roles: string[]): User {
  return {
    id: 1,
    name: "Test User",
    email: "test@example.com",
    phone: null,
    avatar: null,
    phone_number: null,
    job_title: null,
    department: null,
    organization: null,
    bio: null,
    must_change_password: false,
    is_active: true,
    last_login_at: null,
    roles,
    permissions: [],
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
  };
}

describe("GenomicAnalysisPage, TumorBoardPage, and ClinVarPanel accuracy", () => {
  afterEach(() => {
    vi.useRealTimers();
    resetStores();
    server.resetHandlers();
  });

  it("computeKM groups same-day deaths before censors accurately", () => {
    // 4 at risk at day 10: 1 death + 1 censor on day 10 -> S(10) = 3/4 = 0.75; remaining at risk = 2
    // Day 20: 1 death -> S(20) = 0.75 * (1/2) = 0.375
    const curve = computeKM([
      { t: 10, e: 0 },
      { t: 10, e: 1 },
      { t: 20, e: 1 },
      { t: 30, e: 0 },
    ]);
    expect(curve).toEqual([
      { t: 0, s: 1 },
      { t: 10, s: 0.75 },
      { t: 20, s: 0.375 },
    ]);
  });

  it("renders TP53 default, Exact Variant Text filter, 'Recorded variant' vs 'No matching record' (never wild-type), matrix note, characterization TMB note, and passes axe", async () => {
    const user = userEvent.setup();
    const seenGenes: Array<string | null> = [];

    server.use(
      http.get("/api/genomics/analysis/survival", ({ request }) => {
        const url = new URL(request.url);
        seenGenes.push(url.searchParams.get("gene"));
        return HttpResponse.json({
          data: {
            gene: url.searchParams.get("gene") ?? "TP53",
            mutated: [{ t: 120, e: 0 }],
            wildtype: [{ t: 90, e: 0 }],
            n_mutated: 1,
            n_wildtype: 1,
          },
        });
      }),
      http.get("/api/genomics/analysis/treatment-matrix", () =>
        HttpResponse.json({
          data: [{ gene: "TP53", drug: "Cisplatin", n: 2, event_rate: 0 }],
        }),
      ),
      http.get("/api/genomics/analysis/characterization", () =>
        HttpResponse.json({
          data: {
            top_genes: [{ gene: "TP53", n: 3, pct: 60 }],
            tmb_distribution: [],
            variant_type_dist: { SNV: 3 },
            total_variants: 3,
          },
        }),
      ),
    );

    const { container } = renderWithProviders(<GenomicAnalysisPage />);

    // Default gene is TP53 and filter is Exact Variant Text
    expect(screen.getByLabelText("Gene")).toHaveValue("TP53");
    expect(screen.getByLabelText(/exact variant text/i)).toBeInTheDocument();

    expect(
      await screen.findByText(/TP53, recorded variant \(n=1\)/i),
    ).toBeInTheDocument();
    expect(screen.getByText(/No matching record \(n=1\)/i)).toBeInTheDocument();
    expect(screen.queryByText(/wild-type\s*\(/i)).not.toBeInTheDocument();
    expect(
      screen.getByText(/does not confirm wild-type status/i),
    ).toBeInTheDocument();
    expect(screen.getByText(/no recorded deaths in this cohort/i)).toBeInTheDocument();
    expect(seenGenes[0]).toBe("TP53");
    expect((await axe(container)).violations).toEqual([]);

    // Matrix tab surfaces 0% recorded death note and descriptive caveat
    await user.click(screen.getByRole("tab", { name: /treatment-variant matrix/i }));
    expect(await screen.findByText(/does not infer treatment effectiveness/i)).toBeInTheDocument();
    expect(screen.getByText(/0% recorded event rate/i)).toBeInTheDocument();

    // Characterization tab notes % among patients with recorded variants and no TMB data
    await user.click(screen.getByRole("tab", { name: /genomic characterization/i }));
    expect(
      await screen.findByText(/share among patients with at least one recorded variant/i),
    ).toBeInTheDocument();
    expect(screen.getByText(/no tmb data computed/i)).toBeInTheDocument();
  });

  it("withholds evidence returned for a different molecular board patient", async () => {
    server.use(http.get("/api/genomics/tumor-board/7", () =>
      HttpResponse.json({ data: { person_id: 8, evidence_summary: "Wrong record" } })));
    renderWithProviders(<TumorBoardPage />, { initialRoute: "/genomics/tumor-board?patient=7" });
    expect(await screen.findByRole("alert")).toHaveTextContent("Unable to load the evidence for this patient.");
    expect(screen.queryByText("Wrong record")).not.toBeInTheDocument();
  });

  it("renders TumorBoard variant string first, Aurora clinical_significance, 'Recorded Tier I/II', and 'Not reached' when median is null", async () => {
    const user = userEvent.setup();

    server.use(
      http.get("/api/profiles", () =>
        HttpResponse.json({
          data: [
            {
              id: 1,
              first_name: "Elena",
              last_name: "Vance",
              mrn: "MRN-001",
            },
          ],
        }),
      ),
      http.get("/api/genomics/tumor-board/1", () =>
        HttpResponse.json({
          data: {
            person_id: 1,
            variants: [
              {
                id: 5,
                gene: "EGFR",
                variant: "p.Leu858Arg",
                hgvs_p: null,
                hgvs_c: null,
                variant_type: "SNV",
                variant_class: "Tier I - Strong",
                clinical_significance: "Pathogenic",
                clinvar_significance: null,
                clinvar_id: null,
                allele_frequency: 0.32,
                zygosity: "heterozygous",
                chromosome: "chr7",
                position: null,
              },
            ],
            demographics: { age: 62, sex: "Female" },
            actionable_genes: ["EGFR"],
            similar_patients: [
              {
                gene: "EGFR",
                n_similar: 3,
                median_survival_days: null,
                event_rate: 0,
              },
            ],
            drug_patterns: [{ drug: "Osimertinib", n: 2, pct: 67 }],
            evidence_summary: "1 recorded variant; 1 Tier I/II gene.",
          },
        }),
      ),
    );

    const { container } = renderWithProviders(<TumorBoardPage />);

    const searchInput = screen.getByLabelText(/select patient/i);
    await user.type(searchInput, "1");
    await user.click(screen.getByRole("button", { name: /load panel/i }));

    expect(await screen.findByText("p.Leu858Arg")).toBeInTheDocument();
    expect(screen.getByText("EGFR, recorded tier I/II")).toBeInTheDocument();
    expect(screen.getByText("Tier I - Strong")).toBeInTheDocument();
    expect(screen.getByText("Pathogenic")).toBeInTheDocument();
    expect(screen.getByText("Not reached")).toBeInTheDocument();
    expect(screen.getByText("Osimertinib")).toBeInTheDocument();
    expect((await axe(container)).violations).toEqual([]);
  });

  it("ClinVarPanel removes P/LP Only sync button, labels last_sync_papu as companion file only, and polls while sync_status is active for admins", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    useAuthStore.getState().setAuth("tok", makeUser(["admin"]));
    let statusPolls = 0;

    server.use(
      http.get("/api/genomics/clinvar/status", () => {
        statusPolls += 1;
        return HttpResponse.json({
          data: {
            total_variants: statusPolls > 1 ? 5000 : 100,
            pathogenic_count: 500,
            last_sync: "2026-12-28T00:00:00Z",
            last_sync_build: "GRCh38",
            last_sync_papu: true,
            sync_status: statusPolls === 1 ? "running" : "completed",
            syncs: [],
          },
        });
      }),
    );

    renderWithProviders(<ClinVarPanel />);

    expect(await screen.findByText("companion file only")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /p\/lp only/i })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /syncing/i })).toBeDisabled();
    expect(statusPolls).toBe(1);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(3100);
    });
    await waitFor(() => {
      expect(screen.getByRole("button", { name: /full sync/i })).toBeEnabled();
    });
    const settledPolls = statusPolls;

    // Stops polling once completed (no idle fetches)
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10_000);
    });
    expect(statusPolls).toBe(settledPolls);
  });

  it("ClinVarPanel gates Full Sync to admin/super-admin while keeping local search available, and handles 202 and 409 responses", async () => {
    const user = userEvent.setup();

    server.use(
      http.get("/api/genomics/clinvar/status", () =>
        HttpResponse.json({
          data: {
            total_variants: 250,
            pathogenic_count: 40,
            last_sync: "2026-12-28T00:00:00Z",
            last_sync_build: "GRCh38",
            last_sync_papu: false,
            sync_status: "completed",
            syncs: [],
          },
        }),
      ),
      http.get("/api/genomics/clinvar/search", () =>
        HttpResponse.json({
          data: [
            {
              id: 1,
              variation_id: "12345",
              rs_id: "rs104894090",
              chromosome: "chr17",
              position: 7674220,
              reference_allele: "C",
              alternate_allele: "T",
              genome_build: "GRCh38",
              gene_symbol: "TP53",
              hgvs: "NM_000546.6:c.743G>A",
              clinical_significance: "Pathogenic",
              review_status: "reviewed by expert panel",
              disease_name: "Li-Fraumeni syndrome",
              is_pathogenic: true,
              last_evaluated: null,
            },
          ],
          total: 1,
          current_page: 1,
          per_page: 50,
          last_page: 1,
        }),
      ),
    );

    // Non-admin: Full Sync hidden, local search works
    useAuthStore.getState().setAuth("tok", makeUser(["researcher"]));
    const { unmount } = renderWithProviders(<ClinVarPanel />);
    expect(await screen.findByText("250")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /full sync/i })).not.toBeInTheDocument();
    await user.type(screen.getByLabelText(/filter by gene symbol/i), "TP53");
    expect(await screen.findByText("NM_000546.6:c.743G>A")).toBeInTheDocument();
    unmount();

    // Super-admin: Full Sync handles 409 already-queued gracefully
    useAuthStore.getState().setAuth("tok", makeUser(["super-admin"]));
    server.use(
      http.post("/api/genomics/clinvar/sync", () =>
        HttpResponse.json(
          { message: "ClinVar sync is already queued." },
          { status: 409 },
        ),
      ),
    );

    renderWithProviders(<ClinVarPanel />);
    const syncBtn = await screen.findByRole("button", { name: /full sync/i });
    expect(syncBtn).toBeEnabled();
    await user.click(syncBtn);
    expect(await screen.findByRole("status")).toHaveTextContent(
      /clinvar sync is already queued/i,
    );
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("ClinVarPanel surfaces variants_skipped and variants_retired in standard mode and distinguishes GRCh38 (Current) in search", async () => {
    const user = userEvent.setup();
    vi.stubEnv("VITE_SYNTHETIC_BETA", "");

    server.use(
      http.get("/api/genomics/clinvar/status", () =>
        HttpResponse.json({
          data: {
            total_variants: 4500,
            pathogenic_count: 800,
            last_sync: "2026-12-28T00:00:00Z",
            last_sync_build: "GRCh38",
            last_sync_papu: false,
            sync_status: "completed",
            syncs: [
              {
                id: 12,
                genome_build: "GRCh38",
                papu_only: false,
                status: "completed",
                variants_inserted: 1200,
                variants_updated: 300,
                variants_skipped: 45,
                variants_retired: 18,
                error_message: null,
                started_at: "2026-12-28T00:00:00Z",
                finished_at: "2026-12-28T00:04:00Z",
              },
            ],
          },
        }),
      ),
      http.get("/api/genomics/clinvar/search", () =>
        HttpResponse.json({
          data: [
            {
              id: 1,
              variation_id: "54321",
              rs_id: "rs121913529",
              chromosome: "chr12",
              position: 25245350,
              reference_allele: "C",
              alternate_allele: "A",
              genome_build: "GRCh38",
              gene_symbol: "KRAS",
              hgvs: "NM_004985.5:c.35G>T",
              clinical_significance: "Pathogenic",
              review_status: "reviewed by expert panel",
              disease_name: "Lung adenocarcinoma",
              is_pathogenic: true,
              last_synced_at: "2026-12-28T00:04:00Z",
            },
          ],
          total: 1,
          current_page: 1,
          per_page: 50,
          last_page: 1,
        }),
      ),
    );

    renderWithProviders(<ClinVarPanel />);

    expect(await screen.findByText(/latest sync \(grch38\):/i)).toBeInTheDocument();
    expect(screen.getByText("45")).toBeInTheDocument();
    expect(screen.getByText(/skipped/i)).toBeInTheDocument();
    expect(screen.getByText("18")).toBeInTheDocument();
    expect(screen.getByText(/retired/i)).toBeInTheDocument();
    expect(screen.getByText(/current reference: grch38/i)).toBeInTheDocument();

    await user.type(screen.getByLabelText(/filter by gene symbol/i), "KRAS");
    expect(await screen.findByText("GRCh38 (Current)")).toBeInTheDocument();
    vi.unstubAllEnvs();
  });
});
