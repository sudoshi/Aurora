import { afterEach, describe, expect, it } from "vitest";
import { http, HttpResponse } from "msw";
import { screen } from "@testing-library/react";
import { server } from "@/test/mocks/server";
import { renderWithProviders, resetStores } from "@/test/utils";
import { useAuthStore } from "@/stores/authStore";
import { ClinVarPanel } from "../ClinVarPanel";
import { ClinVarSyncCard } from "../ClinVarSyncCard";

afterEach(() => resetStores());

const nothing = () => undefined;

function serveStatus(fields: Record<string, unknown>) {
  server.use(http.get("/api/genomics/clinvar/status", () => HttpResponse.json({
    data: { total_variants: 0, pathogenic_count: 0, last_sync: null, last_sync_build: null, last_sync_papu: null, sync_status: null, syncs: [], ...fields },
  })));
}

describe("ClinVarSyncCard", () => {
  it("explains why the sync is off where the site is not connected", async () => {
    serveStatus({ sync_available: false });
    renderWithProviders(<ClinVarSyncCard onShowAll={nothing} onShowPathogenic={nothing} />);
    expect(await screen.findByRole("note")).toHaveTextContent(/not connected to NCBI/i);
    expect(screen.getByRole("button", { name: /full sync/i })).toBeDisabled();
  });

  it("lets an administrator start a sync on a connected site", async () => {
    useAuthStore.setState({ isAdmin: () => true });
    serveStatus({ sync_available: true });
    renderWithProviders(<ClinVarSyncCard onShowAll={nothing} onShowPathogenic={nothing} />);
    expect(await screen.findByText("Never")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /full sync/i })).toBeEnabled();
    expect(screen.queryByRole("note")).not.toBeInTheDocument();
  });
});

describe("ClinVarPanel", () => {
  it("shows the ClinVar title, which has the protein change", async () => {
    serveStatus({ total_variants: 1, sync_available: true });
    server.use(http.get("/api/genomics/clinvar/search", () => HttpResponse.json({
      data: [{ id: 1, variation_id: "2538", rs_id: "rs61752717", name: "NM_000243.3(MEFV):c.2080A>G (p.Met694Val)", hgvs: "NC_000016.10:g.3243407T>C", chromosome: "16", position: 3243407, reference_allele: "T", alternate_allele: "C", genome_build: "GRCh38", gene_symbol: "MEFV", clinical_significance: "Pathogenic", disease_name: "Familial Mediterranean fever", review_status: "reviewed by expert panel", is_pathogenic: true, last_synced_at: null }],
      total: 1, current_page: 1, per_page: 50, last_page: 1,
    })));
    renderWithProviders(<ClinVarPanel initialGene="MEFV" />);
    expect(await screen.findByText("NM_000243.3(MEFV):c.2080A>G (p.Met694Val)")).toBeInTheDocument();
  });
});
