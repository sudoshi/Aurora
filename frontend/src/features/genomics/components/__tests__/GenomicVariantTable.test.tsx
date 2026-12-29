import { describe, it, expect, afterEach, vi } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import { http, HttpResponse, delay } from "msw";
import { server } from "@/test/mocks/server";
import { renderWithProviders, resetStores } from "@/test/utils";
import { createMockVariant, createMockInteraction } from "@/test/factories";
import { GenomicVariantTable } from "../GenomicVariantTable";

vi.mock("../VariantExpandedRow", () => ({
  VariantExpandedRow: () => <div data-testid="expanded-row">Expanded</div>,
}));

describe("GenomicVariantTable", () => {
  afterEach(() => {
    resetStores();
    server.resetHandlers();
  });

  const interactions = [createMockInteraction()];

  it("shows loading state", async () => {
    server.use(
      http.get("/api/genomics/variants", async () => {
        await delay(2000);
        return HttpResponse.json({
          data: [],
          current_page: 1,
          last_page: 1,
          per_page: 25,
          total: 0,
        });
      }),
    );

    renderWithProviders(
      <GenomicVariantTable patientId={100} interactions={interactions} />,
    );

    await waitFor(() => {
      expect(screen.getByText("Loading variants...")).toBeInTheDocument();
    });
  });

  it("renders variant rows from API", async () => {
    const variants = [
      createMockVariant({ id: 1, gene_symbol: "BRCA1", hgvs_p: "p.Gln1756fs" }),
      createMockVariant({ id: 2, gene_symbol: "EGFR", hgvs_p: "p.Leu858Arg" }),
    ];

    server.use(
      http.get("/api/genomics/variants", () => {
        return HttpResponse.json({
          data: variants,
          current_page: 1,
          last_page: 1,
          per_page: 25,
          total: 2,
        });
      }),
    );

    renderWithProviders(
      <GenomicVariantTable patientId={100} interactions={interactions} />,
    );

    await waitFor(() => {
      expect(screen.getByText("BRCA1")).toBeInTheDocument();
    });
    expect(screen.getByText("EGFR")).toBeInTheDocument();
  });

  it("shows empty state when no variants match", async () => {
    server.use(
      http.get("/api/genomics/variants", () => {
        return HttpResponse.json({
          data: [],
          current_page: 1,
          last_page: 1,
          per_page: 25,
          total: 0,
        });
      }),
    );

    renderWithProviders(
      <GenomicVariantTable patientId={100} interactions={interactions} />,
    );

    await waitFor(() => {
      expect(screen.getByText("No variants match filters")).toBeInTheDocument();
    });
  });

  it("renders pagination when multiple pages", async () => {
    const variants = Array.from({ length: 25 }, (_, i) =>
      createMockVariant({ id: i + 1, gene_symbol: `GENE${i}` }),
    );

    server.use(
      http.get("/api/genomics/variants", () => {
        return HttpResponse.json({
          data: variants,
          current_page: 1,
          last_page: 3,
          per_page: 25,
          total: 75,
        });
      }),
    );

    renderWithProviders(
      <GenomicVariantTable patientId={100} interactions={interactions} />,
    );

    await waitFor(() => {
      expect(screen.getByText("Page 1 of 3")).toBeInTheDocument();
    });
  });

  it("reads ApiResponse::paginated meta.total and avoids chr:null when position is null", async () => {
    const variants = [
      createMockVariant({
        id: 10,
        gene_symbol: "PTEN",
        chromosome: "chr10",
        position: null,
        hgvs_p: null,
        hgvs_c: null,
      }),
      createMockVariant({
        id: 11,
        gene_symbol: "SMAD4",
        chromosome: "chr18",
        position: null,
        hgvs_p: null,
        hgvs_c: null,
      }),
    ];

    server.use(
      http.get("/api/genomics/variants", () => {
        return HttpResponse.json({
          data: variants,
          meta: {
            page: 1,
            per_page: 25,
            total: 2,
            last_page: 1,
          },
        });
      }),
    );

    renderWithProviders(
      <GenomicVariantTable patientId={1} interactions={interactions} />,
    );

    await waitFor(() => {
      expect(
        screen.getByRole("heading", { name: /all variants \(2\)/i }),
      ).toBeInTheDocument();
    });
    expect(screen.getByText("PTEN")).toBeInTheDocument();
    expect(screen.getByText("SMAD4")).toBeInTheDocument();
    expect(screen.getByText("chr10")).toBeInTheDocument();
    expect(screen.getByText("chr18")).toBeInTheDocument();
    expect(screen.queryByText(/null/i)).not.toBeInTheDocument();

    // Offers only one combined VUS / Uncertain Significance filter choice
    const sigSelect = screen.getByLabelText(/filter variants by clinical significance/i);
    const vusOptions = Array.from(sigSelect.querySelectorAll("option")).filter((opt) =>
      /vus|uncertain/i.test(opt.textContent ?? ""),
    );
    expect(vusOptions).toHaveLength(1);
  });
});
