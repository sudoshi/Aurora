import { afterEach, describe, expect, it } from "vitest";
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { fail, localIso, ok, paged, route } from "@/test/api";
import { renderWithProviders, resetStores } from "@/test/utils";
import { ToastContainer } from "@/components/ui/Toast";
import CaseListPage from "../../pages/CaseListPage";

const archived = (id: number, title: string, can_restore: boolean) => ({
  id, title, can_restore, status: "archived", specialty: "oncology", urgency: "routine", case_type: "tumor_board", patient_id: 3, clinical_question: null, summary: null,
  created_by: 1, closed_at: localIso(2026, 5, 2), created_at: localIso(2026, 1, 1), updated_at: localIso(2026, 5, 2), patient: { id: 3, mrn: "SYN-3", first_name: "Wren", last_name: "Ashdown" },
});

describe("Archived cases", () => {
  afterEach(() => resetStores());

  it("lists them under the status filter and restores one", async () => {
    const user = userEvent.setup();
    let rows = [archived(1, "Old mass", true), archived(2, "Not mine", false)];
    route("get", "/api/workspace/patients", () => ok([]));
    const lists = route("get", "/api/cases", () => paged(rows));
    route("post", "/api/cases/1/restore", (_, count) => {
      if (count === 1) return fail(403, "You cannot restore this case.");
      rows = rows.slice(1);
      return ok(archived(1, "Old mass", true));
    });
    renderWithProviders(<><CaseListPage /><ToastContainer /></>, { initialRoute: "/cases" });
    await user.selectOptions(screen.getByLabelText("Status"), "Archived");
    const restore = await screen.findByRole("button", { name: "Restore Old mass" });
    expect(lists.at(-1)?.query.status).toBe("archived");
    expect(screen.getAllByText("Wren Ashdown · MRN SYN-3, archived May 2, 2026")).toHaveLength(2);
    expect(restore).toHaveAccessibleDescription("Wren Ashdown · MRN SYN-3, archived May 2, 2026");
    // An archived case cannot be opened, so its title is not a link.
    expect(screen.queryByRole("link", { name: "Old mass" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Restore Not mine" })).not.toBeInTheDocument();
    await user.click(restore);
    expect(await screen.findByRole("alert")).toHaveTextContent("You cannot restore this case.");
    await user.click(restore);
    expect(await screen.findByText("Old mass is active again")).toBeInTheDocument();
  });
});
