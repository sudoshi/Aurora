import { afterEach, describe, expect, it } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { paged, route } from "@/test/api";
import { renderWithProviders, resetStores } from "@/test/utils";
import { StagedVariantTable } from "../StagedVariantTable";

const row = { id: 1, sample_id: "S-9", mapping_status: "unmatched", mapping_message: "No patient has this MRN", chromosome: "7", position: 140753336, reference_allele: "A", alternate_allele: "T", gene_symbol: "BRAF", variant: "V600E", patient: null };

describe("Variants waiting for import", () => {
  afterEach(() => resetStores());

  it("gives the reason a variant has no patient, and filters by match", async () => {
    const user = userEvent.setup();
    const calls = route("get", "/api/genomics/uploads/3/staged-variants", ({ query }) => paged(query.mapping_status === "matched" ? [] : [row], { total: 60, last_page: 3 }));
    renderWithProviders(<StagedVariantTable uploadId={3} />);
    expect(await screen.findByText("No patient has this MRN")).toBeInTheDocument();
    expect(screen.getByText("BRAF V600E")).toBeInTheDocument();
    expect(screen.getByText("7:140753336 A>T")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Next page of variants" }));
    await waitFor(() => expect(calls.at(-1)?.query).toEqual({ page: "2" }));
    await user.selectOptions(screen.getByLabelText("Match"), "Matched");
    expect(await screen.findByText("No variant is in this state.")).toBeInTheDocument();
    expect(calls.at(-1)?.query).toEqual({ page: "1", mapping_status: "matched" });
  });
});
