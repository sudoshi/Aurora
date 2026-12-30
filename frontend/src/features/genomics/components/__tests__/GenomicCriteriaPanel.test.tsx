import { describe, it, expect, afterEach } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { server } from "@/test/mocks/server";
import { renderWithProviders, resetStores } from "@/test/utils";
import { createMockUser } from "@/test/factories";
import { useAuthStore } from "@/stores/authStore";
import { GenomicCriteriaPanel } from "../GenomicCriteriaPanel";

afterEach(() => resetStores());

interface Saved { id: number; name: string }

/** Keeps criteria in memory, so each write shows in the next read. */
function serveCriteria(initial: Saved[]) {
  let items: Saved[] = initial;
  const stamp = { created_by: 1, description: null, is_shared: false, created_at: "2026-12-01T00:00:00Z", updated_at: "2026-12-01T00:00:00Z" };
  server.use(
    http.get("/api/genomics/criteria", () => HttpResponse.json({ data: items })),
    http.post("/api/genomics/criteria", async ({ request }) => {
      const item = { ...stamp, ...((await request.json()) as object), id: 9 } as unknown as Saved;
      items = [...items, item];
      return HttpResponse.json({ data: item }, { status: 201 });
    }),
    http.put("/api/genomics/criteria/:id", async ({ params, request }) => {
      const body = (await request.json()) as object;
      items = items.map((i) => (i.id === Number(params.id) ? { ...i, ...body } : i));
      return HttpResponse.json({ data: items.find((i) => i.id === Number(params.id)) });
    }),
    http.delete("/api/genomics/criteria/:id", ({ params }) => {
      items = items.filter((i) => i.id !== Number(params.id));
      return HttpResponse.json({ data: null });
    }),
  );
  return () => items;
}

const existing = {
  id: 4, name: "EGFR carriers", criteria_type: "gene_mutation", criteria_definition: { gene: "EGFR", exclude: false },
  created_by: 1, description: null, is_shared: false, created_at: "2026-12-01T00:00:00Z", updated_at: "2026-12-01T00:00:00Z",
};

describe("GenomicCriteriaPanel", () => {
  it("creates a criterion", async () => {
    const user = userEvent.setup();
    const items = serveCriteria([]);
    renderWithProviders(<GenomicCriteriaPanel />);

    await screen.findByText("No criteria saved");
    await user.click(screen.getByRole("button", { name: "New criterion" }));
    const dialog = within(screen.getByRole("dialog"));
    await user.type(dialog.getByLabelText("Gene"), "kras");
    await user.type(dialog.getByLabelText("Name"), "KRAS carriers");
    await user.click(dialog.getByRole("button", { name: "Save criterion" }));

    expect(await screen.findByText("KRAS carriers")).toBeInTheDocument();
    expect(items()[0]).toMatchObject({ criteria_type: "gene_mutation", criteria_definition: { gene: "KRAS", exclude: false } });
  });

  it("edits and deletes a criterion", async () => {
    const user = userEvent.setup();
    serveCriteria([existing]);
    useAuthStore.getState().setAuth("tok", createMockUser({ id: existing.created_by }));
    renderWithProviders(<GenomicCriteriaPanel />);

    await user.click(await screen.findByRole("button", { name: "Edit EGFR carriers" }));
    const name = within(screen.getByRole("dialog")).getByLabelText("Name");
    await user.clear(name);
    await user.type(name, "EGFR any");
    await user.click(screen.getByRole("button", { name: "Save criterion" }));

    await user.click(await screen.findByRole("button", { name: "Delete EGFR any" }));
    await user.click(screen.getByRole("button", { name: "Delete" }));
    await waitFor(() => expect(screen.getByText("No criteria saved")).toBeInTheDocument());
  });

  it("offers no changes to a colleague's shared criterion", async () => {
    serveCriteria([existing]);
    useAuthStore.getState().setAuth("tok", createMockUser({ id: 77, roles: ["attending"] }));
    renderWithProviders(<GenomicCriteriaPanel />);

    expect(await screen.findByText("EGFR carriers")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Edit EGFR carriers" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Delete EGFR carriers" })).not.toBeInTheDocument();
  });
});
