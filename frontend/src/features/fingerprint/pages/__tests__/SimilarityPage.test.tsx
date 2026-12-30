import { afterEach, describe, expect, it } from "vitest";
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { server } from "@/test/mocks/server";
import { createMockUser } from "@/test/factories";
import { renderWithProviders, resetStores } from "@/test/utils";
import { useAuthStore } from "@/stores/authStore";
import { rebalance } from "../../lib/similarity";
import { SimilarityPage } from "../SimilarityPage";

afterEach(() => {
  resetStores();
  server.resetHandlers();
});

const patient = (id: number, first: string, last: string) => ({ id, mrn: `SYN-${id}`, first_name: first, last_name: last });

function setup(permissions: string[]) {
  useAuthStore.getState().setAuth("test-token", createMockUser({ id: 1, name: "Dr. Clinician", roles: [], permissions }));
  server.use(
    http.get("/api/workspace/patients", () => HttpResponse.json({ data: [patient(1, "Ada", "Poe"), patient(2, "Ben", "Orr"), patient(3, "Cyd", "Nash")] })),
    http.get("/api/fingerprint/stats", () => HttpResponse.json({ data: { total_fingerprinted: 2, genomic_coverage: 1, volumetric_coverage: 1, clinical_coverage: 2, full_coverage: 1, outcomes_annotated: 20 } })),
  );
}

describe("SimilarityPage", () => {
  it("encodes past a patient with nothing to encode and says who was skipped", async () => {
    const user = userEvent.setup();
    setup(["fingerprint.view", "fingerprint.admin"]);
    const sent: number[][] = [];
    server.use(http.post("/api/fingerprint/encode-batch", async ({ request }) => {
      const { patient_ids: ids } = (await request.json()) as { patient_ids: number[] };
      sent.push(ids);
      const index = ids.indexOf(2);
      return index === -1
        ? HttpResponse.json({ data: ids.map((id) => ({ patient_id: id, dimension_count: 1 })) })
        : HttpResponse.json({ message: "Batch stopped due to missing inputs.", errors: { completed: index, stopped_at_index: index } }, { status: 422 });
    }));
    renderWithProviders(<SimilarityPage />);
    await user.click(screen.getByRole("button", { name: "Encode patients" }));
    await user.click(await screen.findByRole("button", { name: "Encode 3 patients" }));
    expect(await screen.findByText("2 patients encoded.")).toBeInTheDocument();
    expect(screen.getByText(/nothing to encode: Ben Orr/)).toBeInTheDocument();
    expect(sent).toEqual([[3, 2, 1], [1]]);
  });

  it("keeps batch encoding visible but off without the permission", async () => {
    setup(["fingerprint.view"]);
    renderWithProviders(<SimilarityPage />);
    expect(screen.getByRole("button", { name: "Encode patients" })).toBeDisabled();
    expect(await screen.findByText("Patients encoded")).toBeInTheDocument();
  });
});

describe("rebalance", () => {
  it("keeps the total at 1", () => {
    const next = rebalance({ genomic: 0.34, volumetric: 0.33, clinical: 0.33 }, "genomic", 0.61);
    expect(next.genomic + next.volumetric + next.clinical).toBeCloseTo(1);
    expect(rebalance({ genomic: 1, volumetric: 0, clinical: 0 }, "genomic", 0)).toEqual({ genomic: 0, volumetric: 0.5, clinical: 0.5 });
  });
});
