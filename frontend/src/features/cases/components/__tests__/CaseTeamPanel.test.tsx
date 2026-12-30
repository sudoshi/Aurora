import { describe, it, expect, afterEach } from "vitest";
import { screen, fireEvent, waitFor, within } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { axe } from "vitest-axe";
import { server } from "@/test/mocks/server";
import { renderWithProviders, resetStores } from "@/test/utils";
import { CaseTeamPanel } from "../CaseTeamPanel";
import type { CaseTeamMember } from "../../types/case";

afterEach(() => {
  resetStores();
  server.resetHandlers();
});

const record = { id: 7, title: "Review findings", patient_id: null, created_by: 1 };
const EXISTING_MEMBERS: CaseTeamMember[] = [
  {
    id: 1,
    case_id: 7,
    user_id: 1,
    role: "coordinator",
    invited_at: "2026-12-01T00:00:00Z",
    accepted_at: null,
    user: { id: 1, name: "Dr. Lead", email: "lead@private.invalid", avatar: null },
  },
  {
    id: 2,
    case_id: 7,
    user_id: 2,
    role: "reviewer",
    invited_at: "2026-12-02T00:00:00Z",
    accepted_at: null,
    user: { id: 2, name: "Dr. Existing", email: "existing@private.invalid", avatar: null },
  },
];

describe("CaseTeamPanel name-based teammate search and invite/remove flows", () => {
  it("searches GET /api/cases/{id}/team/candidates, supports keyboard selection, distinguishes error vs empty, hides emails, posts/deletes via existing routes, and passes axe", async () => {
    const addedPayloads: unknown[] = [];
    const deletedUserIds: string[] = [];
    let searchAttempts = 0;

    server.use(
      http.get("/api/cases/7/team/candidates", ({ request }) => {
        const q = new URL(request.url).searchParams.get("q") ?? "";
        searchAttempts += 1;
        if (q === "err") {
          return HttpResponse.json(
            { message: "Forbidden candidate lookup" },
            { status: 403 },
          );
        }
        if (q === "nobody") {
          return HttpResponse.json({ success: true, data: [] });
        }
        return HttpResponse.json({
          success: true,
          data: [
            { id: 14, name: "Dr. Maya Lin" },
            { id: 15, name: "Dr. Marcus Lee" },
          ],
        });
      }),
      http.post("/api/cases/7/team", async ({ request }) => {
        const body = await request.json();
        addedPayloads.push(body);
        return HttpResponse.json(
          {
            success: true,
            data: {
              id: 3,
              case_id: 7,
              user_id: 15,
              role: "presenter",
              invited_at: "2026-12-29T00:00:00Z",
              accepted_at: null,
              user: { id: 15, name: "Dr. Marcus Lee", email: "marcus@private.invalid", avatar: null },
            },
          },
          { status: 201 },
        );
      }),
      http.delete("/api/cases/7/team/:userId", ({ params }) => {
        deletedUserIds.push(String(params.userId));
        return new HttpResponse(null, { status: 204 });
      }),
    );

    const { container } = renderWithProviders(
      <CaseTeamPanel record={record} teamMembers={EXISTING_MEMBERS} />,
    );

    // Email addresses must NOT be exposed in the team list
    expect(screen.queryByText(/private\.invalid/i)).not.toBeInTheDocument();

    // Open Add Member dialog
    fireEvent.click(screen.getByRole("button", { name: /^add member$/i }));
    const dialog = screen.getByRole("dialog", { name: /add team member/i });
    const searchInput = within(dialog).getByRole("combobox", { name: /^teammate$/i });
    const submitBtn = within(dialog).getByRole("button", { name: /^add member$/i });
    expect(submitBtn).toHaveAccessibleDescription(/No linked patient.*Case 7.*Review findings/);
    expect(submitBtn).toBeDisabled();

    // 1-char input shows helper text and does not fire search
    fireEvent.change(searchInput, { target: { value: "m" } });
    expect(screen.getByText(/enter at least 2 characters/i)).toBeInTheDocument();
    expect(searchAttempts).toBe(0);

    // Error state is distinct from empty state
    fireEvent.change(searchInput, { target: { value: "err" } });
    expect(await screen.findByRole("alert")).toHaveTextContent(
      /forbidden candidate lookup/i,
    );
    expect(screen.queryByText(/no matching teammates/i)).not.toBeInTheDocument();

    // Empty state
    fireEvent.change(searchInput, { target: { value: "nobody" } });
    expect(await screen.findByText(/no one matches/i)).toBeInTheDocument();

    // Valid search -> keyboard ArrowDown x2 + Enter selects Dr. Marcus Lee
    fireEvent.change(searchInput, { target: { value: "ma" } });
    await screen.findByRole("option", { name: "Dr. Maya Lin" });
    expect((await axe(dialog)).violations).toEqual([]);

    fireEvent.keyDown(searchInput, { key: "ArrowDown" });
    fireEvent.keyDown(searchInput, { key: "ArrowDown" });
    expect(screen.getByRole("option", { name: "Dr. Marcus Lee" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    fireEvent.keyDown(searchInput, { key: "Enter" });

    expect(screen.getByRole("status")).toHaveTextContent("Dr. Marcus Lee");
    expect(submitBtn).toBeEnabled();

    // Change role to presenter and submit
    fireEvent.change(screen.getByLabelText(/^role$/i), { target: { value: "presenter" } });
    fireEvent.click(submitBtn);

    await waitFor(() =>
      expect(addedPayloads).toEqual([{ user_id: 15, role: "presenter" }]),
    );
    expect(await screen.findByRole("status")).toHaveTextContent(
      /added dr\. marcus lee to the team/i,
    );

    // Remove existing non-creator member via DELETE /api/cases/7/team/2
    fireEvent.click(screen.getByRole("button", { name: "Remove Dr. Existing" }));
    await waitFor(() => expect(deletedUserIds).toEqual(["2"]));
    expect((await axe(container)).violations).toEqual([]);
  });

  it("surfaces POST /team failure inside the Add Team Member dialog", async () => {
    server.use(
      http.get("/api/cases/7/team/candidates", () =>
        HttpResponse.json({ success: true, data: [{ id: 14, name: "Dr. Maya Lin" }] }),
      ),
      http.post("/api/cases/7/team", () =>
        HttpResponse.json(
          { message: "User is already on this case team." },
          { status: 422 },
        ),
      ),
    );

    renderWithProviders(
      <CaseTeamPanel record={record} teamMembers={EXISTING_MEMBERS} />,
    );

    fireEvent.click(screen.getByRole("button", { name: /^add member$/i }));
    const dialog = screen.getByRole("dialog", { name: /add team member/i });
    fireEvent.change(within(dialog).getByRole("combobox", { name: /^teammate$/i }), {
      target: { value: "maya" },
    });
    fireEvent.click(await within(dialog).findByRole("option", { name: "Dr. Maya Lin" }));
    fireEvent.click(within(dialog).getByRole("button", { name: /^add member$/i }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      /user is already on this case team/i,
    );
  });
});
