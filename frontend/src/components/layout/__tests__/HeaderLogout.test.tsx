import { describe, it, expect, afterEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { http, HttpResponse } from "msw";
import { server } from "@/test/mocks/server";
import { resetStores } from "@/test/utils";
import { createMockUser } from "@/test/factories";
import { useAuthStore } from "@/stores/authStore";
import { useAbbyStore } from "@/stores/abbyStore";
import { useProfileStore } from "@/stores/profileStore";
import { useUiStore } from "@/stores/uiStore";
import { Header } from "../Header";

function renderHeaderWithClient(queryClient: QueryClient) {
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={["/"]}>
        <Routes>
          <Route path="/" element={<Header />} />
          <Route path="/login" element={<div>Login Screen</div>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

function seedAuthenticatedSession(queryClient: QueryClient) {
  useAuthStore
    .getState()
    .setAuth("tok-user-a", createMockUser({ id: 1, name: "Dr. Alice" }));

  queryClient.setQueryData(["cases"], [{ id: 101, title: "Sensitive Oncology Case" }]);
  queryClient.setQueryData(["profiles", 7], { id: 7, name: "Patient X" });

  useAbbyStore.getState().setPanelOpen(true);
  useAbbyStore.getState().setConversationId(55);
  useAbbyStore.getState().addMessage({
    id: "m1",
    role: "user",
    content: "Summarize Patient X genomics",
    timestamp: new Date(),
  });
  useAbbyStore.getState().setConversationList([
    {
      id: 55,
      title: "Patient X genomics",
      page_context: "patient_profile",
      created_at: new Date().toISOString(),
      messages_count: 2,
    },
  ]);

  useProfileStore.getState().addRecentProfile({
    patientId: 7,
    name: "Patient X",
    mrn: "MRN-007",
  });
  useUiStore.getState().setCommandPaletteOpen(true);
}

describe("Header UserDropdown Logout", () => {
  afterEach(() => {
    resetStores();
    server.resetHandlers();
  });

  it("calls POST /api/auth/logout with bearer token and clears React Query, Abby history, recent profiles, and auth state", async () => {
    const user = userEvent.setup();
    let capturedAuthHeader: string | null = null;
    let logoutCalled = false;

    server.use(
      http.get("/api/commons/notifications/unread-count", () =>
        HttpResponse.json({ data: { count: 0 } }),
      ),
      http.post("/api/auth/logout", ({ request }) => {
        logoutCalled = true;
        capturedAuthHeader = request.headers.get("authorization");
        return HttpResponse.json({ message: "Logged out" });
      }),
    );

    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    seedAuthenticatedSession(queryClient);

    renderHeaderWithClient(queryClient);

    await user.click(screen.getByRole("button", { name: /dr\. alice/i }));
    await user.click(screen.getByRole("menuitem", { name: /logout/i }));

    expect(await screen.findByText("Login Screen")).toBeInTheDocument();

    expect(logoutCalled).toBe(true);
    expect(capturedAuthHeader).toBe("Bearer tok-user-a");

    // Auth state cleared
    expect(useAuthStore.getState().isAuthenticated).toBe(false);
    expect(useAuthStore.getState().token).toBeNull();
    expect(useAuthStore.getState().user).toBeNull();

    // Cached clinical queries cleared so next sign-in never sees them
    expect(queryClient.getQueryData(["cases"])).toBeUndefined();
    expect(queryClient.getQueryData(["profiles", 7])).toBeUndefined();

    // Abby history, active conversation, and panel state cleared
    expect(useAbbyStore.getState().conversationId).toBeNull();
    expect(useAbbyStore.getState().conversationList).toEqual([]);
    expect(useAbbyStore.getState().panelOpen).toBe(false);
    expect(
      useAbbyStore.getState().messages.some((m) => /Patient X/.test(m.content)),
    ).toBe(false);

    // Recent patient profiles & UI state cleared
    expect(useProfileStore.getState().recentProfiles).toEqual([]);
    expect(useUiStore.getState().commandPaletteOpen).toBe(false);
  });

  it("still clears auth, React Query, Abby history, and recent profiles when logout request fails (offline)", async () => {
    const user = userEvent.setup();

    server.use(
      http.get("/api/commons/notifications/unread-count", () =>
        HttpResponse.json({ data: { count: 0 } }),
      ),
      http.post("/api/auth/logout", () => HttpResponse.error()),
    );

    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    seedAuthenticatedSession(queryClient);

    renderHeaderWithClient(queryClient);

    await user.click(screen.getByRole("button", { name: /dr\. alice/i }));
    await user.click(screen.getByRole("menuitem", { name: /logout/i }));

    await waitFor(() => {
      expect(screen.getByText("Login Screen")).toBeInTheDocument();
    });

    expect(useAuthStore.getState().isAuthenticated).toBe(false);
    expect(useAuthStore.getState().token).toBeNull();
    expect(queryClient.getQueryData(["cases"])).toBeUndefined();
    expect(queryClient.getQueryData(["profiles", 7])).toBeUndefined();
    expect(useAbbyStore.getState().conversationId).toBeNull();
    expect(useAbbyStore.getState().conversationList).toEqual([]);
    expect(useProfileStore.getState().recentProfiles).toEqual([]);
  });
});
