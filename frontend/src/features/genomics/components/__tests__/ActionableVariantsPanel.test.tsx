import { describe, it, expect, afterEach, vi } from "vitest";
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders, resetStores } from "@/test/utils";
import { createMockVariant } from "@/test/factories";
import { ActionableVariantsPanel } from "../ActionableVariantsPanel";
import type { PatientVariantSummary } from "../../types";

vi.mock("@/features/patient-profile/components/InlineActionMenu", () => ({
  InlineActionMenu: () => null,
}));

describe("ActionableVariantsPanel", () => {
  afterEach(() => {
    resetStores();
  });

  const defaultProps = {
    interactions: [],
    correlations: [],
    drugExposures: [],
    patientId: 100,
  };

  it("does not recategorize blank, conflicting, benign, or likely-risk variants into P/LP or VUS", () => {
    const variants = [
      createMockVariant({ id: 1, clinvar_significance: "Benign" }),
      createMockVariant({ id: 2, clinvar_significance: "" }),
      createMockVariant({ id: 3, clinvar_significance: null }),
      createMockVariant({ id: 4, clinvar_significance: "Conflicting interpretations of pathogenicity" }),
      createMockVariant({ id: 5, clinvar_significance: "Likely risk allele" }),
      createMockVariant({ id: 6, clinvar_significance: "Likely benign" }),
    ];
    const { container } = renderWithProviders(
      <ActionableVariantsPanel {...defaultProps} variants={variants} />,
    );
    expect(container.firstChild).toBeNull();
  });

  it("renders recorded classification headings, prefers v.variant, and accepts exact Pathogenic/Likely_pathogenic", () => {
    const variant = createMockVariant({
      id: 1,
      gene_symbol: "BRCA2",
      variant: "c.5946delT (p.Ser1982fs)",
      hgvs_p: null,
      hgvs_c: null,
      clinvar_significance: "Pathogenic/Likely_pathogenic",
    });
    renderWithProviders(
      <ActionableVariantsPanel {...defaultProps} variants={[variant]} />,
    );
    expect(
      screen.getByText("Recorded Pathogenic / Likely Pathogenic Variants"),
    ).toBeInTheDocument();
    expect(screen.getByText("c.5946delT (p.Ser1982fs)")).toBeInTheDocument();
    expect(screen.getByText("Recorded: Pathogenic / Likely pathogenic")).toBeInTheDocument();
  });

  it("renders VUS accordion and toggles on click", async () => {
    const user = userEvent.setup();
    const vusVariant = createMockVariant({
      id: 2,
      clinvar_significance: "Uncertain significance",
      gene_symbol: "TP53",
      variant: "p.R248Q",
      hgvs_p: null,
    });
    renderWithProviders(
      <ActionableVariantsPanel {...defaultProps} variants={[vusVariant]} />,
    );
    expect(
      screen.getByText("Recorded Variants of Uncertain Significance"),
    ).toBeInTheDocument();

    expect(screen.queryByText("TP53")).not.toBeInTheDocument();

    await user.click(screen.getByRole("button"));
    expect(screen.getByText("TP53")).toBeInTheDocument();
    expect(screen.getByText("p.R248Q")).toBeInTheDocument();
  });

  it("shows full server counts, truncation notices, and links to All Variants table", () => {
    const summary: PatientVariantSummary = {
      total_variant_count: 320,
      pathogenic_count: 145,
      uncertain_count: 112,
      unclassified_count: 40,
      other_count: 23,
      pathogenic: [
        createMockVariant({ id: 1, gene_symbol: "EGFR", variant: "p.L858R", clinvar_significance: "Pathogenic" }),
      ],
      uncertain: [
        createMockVariant({ id: 2, gene_symbol: "TP53", variant: "p.R175H", clinvar_significance: "VUS" }),
      ],
      pathogenic_truncated: true,
      uncertain_truncated: true,
    };

    renderWithProviders(
      <ActionableVariantsPanel {...defaultProps} summary={summary} />,
    );

    expect(screen.getByText(/recorded classifications \(320 total\)/i)).toBeInTheDocument();
    expect(screen.getByText("(145)")).toBeInTheDocument();
    expect(screen.getByText("(112)")).toBeInTheDocument();
    expect(
      screen.getByText(/showing newest 1 of 145 recorded pathogenic \/ likely pathogenic variants/i),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/showing newest 1 of 112 recorded vus \/ uncertain significance variants/i),
    ).toBeInTheDocument();
    const links = screen.getAllByRole("link", { name: /all variants table/i });
    expect(links.length).toBeGreaterThanOrEqual(3);
    expect(links[0]).toHaveAttribute("href", "#all-variants-table");
  });
});
