import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HttpResponse } from "msw";
import { fail, ok, route } from "@/test/api";
import { renderWithProviders, resetStores } from "@/test/utils";
import { DrugReferenceTab } from "../DrugReferenceTab";

const association = (id: number, gene: string, drug: string, overrides: object = {}) => ({
  id, gene, variant_pattern: "*", drug, drug_class: null, relationship: "sensitive", evidence_level: "1A", indication: null, mechanism: null, source: "fda", source_url: null, oncokb_last_synced_at: null, last_verified_at: new Date().toISOString(), ...overrides,
});
const rows = () => within(screen.getByRole("table")).getAllByRole("row").slice(1);

describe("DrugReferenceTab", () => {
  beforeEach(() => {
    route("get", "/api/genomics/interactions", () => HttpResponse.json({ data: [
      association(1, "KIT", "Imatinib", { drug_class: "Kinase inhibitor", indication: "GIST", mechanism: "KIT inhibition" }),
      association(2, "KRAS", "Cetuximab", { relationship: "resistant", last_verified_at: null }),
      association(3, "DPYD", "Fluorouracil", { relationship: "dose_adjustment", source: "pharmgkb" }),
    ] }));
  });
  afterEach(() => resetStores());

  it("finds by gene, drug or class, together with the effect", async () => {
    const user = userEvent.setup();
    renderWithProviders(<DrugReferenceTab />);
    await screen.findByText("Imatinib");
    await user.type(screen.getByLabelText("Filter by gene or drug"), "KINASE");
    expect(rows()).toHaveLength(1);
    expect(rows()[0]).toHaveTextContent("GIST. KIT inhibition");
    await user.selectOptions(screen.getByLabelText("Filter by effect"), "Resistant");
    expect(screen.getByText("No association matches")).toBeInTheDocument();
    await user.clear(screen.getByLabelText("Filter by gene or drug"));
    expect(rows()).toHaveLength(1);
    expect(rows()[0]).toHaveTextContent("Cetuximab");
    expect(rows()[0]).toHaveTextContent("Not recorded");
  });

  it("marks evidence that was not verified in the last month", async () => {
    renderWithProviders(<DrugReferenceTab />);
    await screen.findByText("Imatinib");
    expect(rows().map((row) => within(row).queryByRole("img", { name: /not verified/ }) !== null)).toEqual([false, true, false]);
  });

  it("loads the second list only when it is opened, and drops an effect it may not have", async () => {
    const user = userEvent.setup();
    const loads = route("get", "/api/radiogenomics/variant-drug-interactions", (_, count) => (count === 1 ? fail(500)
      : ok([{ gene_symbol: "TTR", drug_name: "Tafamidis", relationship: "sensitive", mechanism: "Stabilization", evidence_level: "Level 1A", evidence_summary: "Approved" }])));
    renderWithProviders(<DrugReferenceTab />);
    await screen.findByText("Imatinib");
    expect(loads).toHaveLength(0);
    await user.selectOptions(screen.getByLabelText("Filter by effect"), "Dose adjustment");
    await user.click(screen.getByRole("button", { name: "Used in patient recommendations" }));
    await user.click(await screen.findByRole("button", { name: /retry|try again/i }));
    expect(await screen.findByText("Tafamidis")).toBeInTheDocument();
    expect(screen.getByText("Level 1A")).toBeInTheDocument();
    expect(screen.getByLabelText("Filter by effect")).toHaveValue("");
  });
});
