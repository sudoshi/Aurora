import { describe, it, expect, afterEach } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { Routes, Route } from "react-router-dom";
import { server } from "@/test/mocks/server";
import { renderWithProviders, resetStores } from "@/test/utils";
import { createMockUser } from "@/test/factories";
import { useAuthStore } from "@/stores/authStore";
import SessionDetailPage from "../SessionDetailPage";

afterEach(() => {
  resetStores();
  server.resetHandlers();
});

const MOCK_SESSION = {
  id: 10,
  title: "Weekly Thoracic Tumor Board",
  description: "Multidisciplinary oncology case review",
  session_type: "tumor_board",
  status: "scheduled",
  scheduled_at: "2026-07-10T14:00:00Z",
  started_at: null,
  ended_at: null,
  duration_minutes: 60,
  created_by: 42,
  notes: null,
  creator: { id: 42, name: "Dr. Creator" },
  participants: [],
  session_cases: [
    {
      id: 1,
      session_id: 10,
      case_id: 99,
      order: 1,
      time_allotted_minutes: 15,
      status: "pending",
      clinical_case: null,
    },
  ],
};

function renderSession() {
  return renderWithProviders(
    <Routes>
      <Route path="/sessions/:id" element={<SessionDetailPage />} />
    </Routes>,
    { initialRoute: "/sessions/10" },
  );
}

describe("SessionDetailPage creator/admin gating & case fallback", () => {
  it("hides management from other clinicians, lets them add their own case, and keeps the Case #ID fallback", async () => {
    server.use(
      http.get("/api/sessions/10", () =>
        HttpResponse.json({ success: true, message: "Session retrieved", data: MOCK_SESSION }),
      ),
      http.get("/api/cases", () =>
        HttpResponse.json({
          data: [{ id: 105, title: "Lung Adenocarcinoma Case" }],
          current_page: 1,
          last_page: 1,
          total: 1,
          per_page: 100,
        }),
      ),
    );

    useAuthStore.getState().setAuth(
      "test-token",
      createMockUser({
        id: 7,
        name: "Dr. Viewer",
        email: "viewer@acumenus.net",
        roles: ["viewer"],
        permissions: [],
      }),
    );

    renderSession();

    await waitFor(() =>
      expect(screen.getByText("Weekly Thoracic Tumor Board")).toBeInTheDocument(),
    );

    expect(screen.getByRole("link", { name: "Case #99" })).toHaveAttribute(
      "href",
      "/cases/99",
    );
    expect(screen.queryByRole("button", { name: /edit session/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /start session/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /invite/i })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Join" })).toBeEnabled();
    // The API accepts a case from any clinician who can open it, and withdrawal only of such a case.
    expect(screen.getByRole("combobox", { name: /select case to attach to agenda/i })).toBeEnabled();
    expect(screen.queryByRole("button", { name: /remove case #99 from agenda/i })).not.toBeInTheDocument();
  });

  it("enables Edit, Start Session, and agenda attachment for the session creator", async () => {
    server.use(
      http.get("/api/sessions/10", () =>
        HttpResponse.json({ success: true, message: "Session retrieved", data: MOCK_SESSION }),
      ),
      http.get("/api/cases", () =>
        HttpResponse.json({
          data: [{ id: 105, title: "Lung Adenocarcinoma Case" }],
          current_page: 1,
          last_page: 1,
          total: 1,
          per_page: 100,
        }),
      ),
    );

    useAuthStore.getState().setAuth(
      "test-token",
      createMockUser({
        id: 42,
        name: "Dr. Creator",
        email: "creator@acumenus.net",
        roles: ["clinical-reviewer"],
        permissions: [],
      }),
    );

    renderSession();

    await waitFor(() =>
      expect(screen.getByText("Weekly Thoracic Tumor Board")).toBeInTheDocument(),
    );

    expect(screen.getByRole("button", { name: /edit session/i })).toBeEnabled();
    expect(screen.getByRole("button", { name: /start session/i })).toBeEnabled();
    expect(screen.getByRole("combobox", { name: /select case to attach to agenda/i })).toBeEnabled();
    expect(screen.getByRole("button", { name: /remove case #99 from agenda/i })).toBeEnabled();
  });

  it.each(["completed", "cancelled"] as const)(
    "hides add/remove agenda controls on %s sessions even for admins/creators",
    async (status) => {
      server.use(
        http.get("/api/sessions/10", () =>
          HttpResponse.json({
            success: true,
            message: "Session retrieved",
            data: { ...MOCK_SESSION, status },
          }),
        ),
        http.get("/api/cases", () =>
          HttpResponse.json({
            data: [{ id: 105, title: "Lung Adenocarcinoma Case" }],
            current_page: 1,
            last_page: 1,
            total: 1,
            per_page: 100,
          }),
        ),
      );

      useAuthStore.getState().setAuth(
        "test-token",
        createMockUser({
          id: 42,
          name: "Dr. Admin",
          email: "admin@acumenus.net",
          roles: ["super-admin"],
          permissions: [],
        }),
      );

      renderSession();

      await waitFor(() =>
        expect(screen.getByText("Weekly Thoracic Tumor Board")).toBeInTheDocument(),
      );

      expect(screen.getByRole("note")).toHaveTextContent(
        new RegExp(`agenda is locked because this session is ${status}`, "i"),
      );
      expect(
        screen.queryByRole("combobox", { name: /select case to attach to agenda/i }),
      ).not.toBeInTheDocument();
      expect(screen.queryByRole("button", { name: /add case/i })).not.toBeInTheDocument();
      expect(
        screen.queryByRole("button", { name: /remove case #99 from agenda/i }),
      ).not.toBeInTheDocument();
    },
  );
});
