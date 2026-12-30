import { describe, it, expect, afterEach, beforeEach } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { server } from "@/test/mocks/server";
import { renderWithProviders, resetStores } from "@/test/utils";
import { VariantClassificationPanel } from "../VariantClassificationPanel";

const LIST = "/api/genomic-variants/42/classifications";
const catalog = {
  PVS1: { category: "pathogenic", default_strength: "very_strong", automatable: false, standalone: false, description: "Null variant in a gene where loss of function causes disease" },
  PM2: { category: "pathogenic", default_strength: "supporting", automatable: true, standalone: false, description: "Absent from population databases" },
};
const pm2 = { id: 1, classification_id: 7, code: "PM2", applied_strength: "supporting", points: 1, data_source: "auto:gnomad", evidence_value: "gnomAD AF=0", rationale: null, set_by: "auto", set_by_user_id: null };

function classification(overrides: Record<string, unknown> = {}) {
  return {
    id: 7, genomic_variant_id: 42, computed_classification: "vus", computed_points: 1, final_classification: null, status: "computed",
    override_reason: null, confirmed_at: null, created_at: "2026-12-20T10:00:00Z", criteria: [pm2], ...overrides,
  };
}
const signedOff = classification({ id: 3, computed_classification: "likely_pathogenic", computed_points: 7, final_classification: "likely_pathogenic", status: "confirmed", confirmed_at: "2026-11-02T10:00:00Z", created_at: "2026-11-01T10:00:00Z", criteria: [] });
const saved = (items: unknown[]) => http.get(LIST, () => HttpResponse.json({ success: true, data: items }));

describe("VariantClassificationPanel", () => {
  beforeEach(() => server.use(http.get("/api/acmg/criteria", () => HttpResponse.json({ success: true, data: catalog }))));
  afterEach(() => resetStores());

  it("sends the evidence and shows the computed result with explained criteria", async () => {
    const user = userEvent.setup();
    let sent: unknown;
    server.use(saved([]), http.post(LIST, async ({ request }) => {
      sent = await request.json();
      return HttpResponse.json({ success: true, data: classification() }, { status: 201 });
    }));
    renderWithProviders(<VariantClassificationPanel genomicVariantId={42} proteinChange="p.Arg175His" />);

    await user.type(await screen.findByLabelText(/population allele frequency/i), "0.00002");
    await user.type(screen.getByLabelText(/revel score/i), "0.85");
    await user.click(screen.getByRole("button", { name: "Classify variant" }));

    expect(await screen.findByText("PM2")).toBeInTheDocument();
    expect(sent).toEqual({ population_af: 0.00002, revel: 0.85, protein_hgvs: "p.Arg175His" });
    expect(screen.getByText(/gnomAD AF=0/)).toBeInTheDocument();
    expect(screen.getByText("Absent from population databases")).toBeInTheDocument();
  });

  it("rejects evidence outside 0 to 1", async () => {
    const user = userEvent.setup();
    server.use(saved([]));
    renderWithProviders(<VariantClassificationPanel genomicVariantId={42} />);

    const field = await screen.findByLabelText(/population allele frequency/i);
    await user.type(field, "1.2");
    expect(screen.getByText("Enter a number from 0 to 1.")).toBeInTheDocument();
    expect(field).toBeInvalid();
    expect(screen.getByRole("button", { name: "Classify variant" })).toBeDisabled();
    await user.clear(field);
    await user.type(field, "1");
    expect(screen.getByRole("button", { name: "Classify variant" })).toBeEnabled();
  });

  it("opens on the newest saved classification and keeps the earlier ones in the history", async () => {
    const user = userEvent.setup();
    server.use(saved([classification(), signedOff]));
    renderWithProviders(<VariantClassificationPanel genomicVariantId={42} />);

    expect(await screen.findByRole("button", { name: "Remove PM2" })).toBeInTheDocument();
    const history = within(screen.getByRole("region", { name: "Classification history" }));
    const [newest, earlier] = history.getAllByRole("button");
    expect(newest).toHaveAttribute("aria-pressed", "true");

    await user.click(earlier);
    expect(screen.getByText(/signed off as likely pathogenic/i)).toBeInTheDocument();
  });

  it("locks a signed-off classification and offers a new one", async () => {
    const user = userEvent.setup();
    server.use(saved([{ ...signedOff, criteria: [pm2] }]));
    renderWithProviders(<VariantClassificationPanel genomicVariantId={42} />);

    expect(await screen.findByText(/it can no longer change/i)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Remove PM2" })).toBeNull();
    expect(screen.queryByLabelText(/add a criterion/i)).toBeNull();
    expect(screen.queryByRole("button", { name: "Sign off" })).toBeNull();

    await user.click(screen.getByRole("button", { name: "Start a new classification" }));
    expect(screen.getByRole("button", { name: "Classify variant" })).toBeInTheDocument();
  });

  it("asks for a reason when the final call differs from the computed one", async () => {
    const user = userEvent.setup();
    let sent: unknown;
    server.use(saved([classification()]), http.post("/api/classifications/7/confirm", async ({ request }) => {
      sent = await request.json();
      return HttpResponse.json({ success: true, data: classification({ status: "confirmed", final_classification: "likely_pathogenic", confirmed_at: "2026-12-29T10:00:00Z" }) });
    }));
    renderWithProviders(<VariantClassificationPanel genomicVariantId={42} />);

    await user.click(await screen.findByRole("button", { name: "Sign off" }));
    const dialog = within(screen.getByRole("dialog"));
    await user.selectOptions(dialog.getByLabelText("Final classification"), "likely_pathogenic");
    expect(dialog.getByRole("button", { name: "Sign off" })).toBeDisabled();
    await user.type(dialog.getByLabelText(/reason/i), "Segregates in the family");
    await user.click(dialog.getByRole("button", { name: "Sign off" }));

    await waitFor(() => expect(screen.getByText(/signed off as likely pathogenic/i)).toBeInTheDocument());
    expect(sent).toEqual({ final_classification: "likely_pathogenic", override_reason: "Segregates in the family" });
  });
});
