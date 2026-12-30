import { useEffect } from "react";
import { describe, it, expect, afterEach, vi } from "vitest";
import { screen, waitFor, cleanup } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Route, Routes } from "react-router-dom";
import { http, HttpResponse } from "msw";
import { axe } from "vitest-axe";
import { server } from "@/test/mocks/server";
import { renderWithProviders, resetStores } from "@/test/utils";
import { useAuthStore } from "@/stores/authStore";
import { createMockUser } from "@/test/factories";
import DashboardLayout from "@/components/layouts/DashboardLayout";
import { SYNTHETIC_BETA_LABEL } from "@/components/ui/SyntheticBetaNotice";
import { UserModal } from "@/features/administration/components/UserModal";
import AuthProvidersPage from "@/features/administration/pages/AuthProvidersPage";
import AiProvidersPage from "@/features/administration/pages/AiProvidersPage";
import LoginPage from "../LoginPage";
import RegisterPage from "../RegisterPage";

const realtimeSpy = vi.fn(() => "connected");
const presenceSpy = vi.fn(() => undefined);
const notificationSpy = vi.fn(() => undefined);

vi.mock("@/lib/useRealtime", () => ({
  useRealtimeConnection: () => realtimeSpy(),
  useRealtimeStatus: () => "connected",
}));

vi.mock("@/features/commons/hooks/usePresence", () => ({
  useGlobalPresence: () => presenceSpy(),
}));

vi.mock("@/features/commons/hooks/useNotificationListener", () => ({
  useNotificationListener: () => notificationSpy(),
}));

describe("VITE_SYNTHETIC_BETA opt-in behavior", () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllEnvs();
    realtimeSpy.mockClear();
    presenceSpy.mockClear();
    notificationSpy.mockClear();
    resetStores();
    server.resetHandlers();
  });

  it("does not show the synthetic beta indicator or block registration in standard builds", () => {
    vi.stubEnv("VITE_SYNTHETIC_BETA", "");

    const { unmount } = renderWithProviders(<LoginPage />);
    expect(screen.queryByText(SYNTHETIC_BETA_LABEL)).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: /create account/i })).toBeInTheDocument();
    unmount();

    const { unmount: unmountRegister } = renderWithProviders(<RegisterPage />);
    expect(screen.queryByText(SYNTHETIC_BETA_LABEL)).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /create account/i })).toBeInTheDocument();
    unmountRegister();

    useAuthStore.getState().setAuth("tok-1", createMockUser());
    renderWithProviders(<DashboardLayout />);
    expect(screen.queryByText(SYNTHETIC_BETA_LABEL)).not.toBeInTheDocument();
  });

  it("shows the accessible indicator in the authenticated shell when VITE_SYNTHETIC_BETA=true", async () => {
    vi.stubEnv("VITE_SYNTHETIC_BETA", "true");
    let unreadLoaded = false;
    server.use(
      http.get("/api/commons/notifications/unread-count", () => {
        unreadLoaded = true;
        return HttpResponse.json({ success: true, data: { count: 0 } });
      }),
    );
    useAuthStore.getState().setAuth("tok-1", createMockUser());

    const { container } = renderWithProviders(<DashboardLayout />);

    const notice = screen.getByTestId("synthetic-beta-notice");
    expect(notice).toBeVisible();
    expect(notice).toHaveTextContent(SYNTHETIC_BETA_LABEL);
    expect(notice).toHaveAttribute("role", "note");
    await waitFor(() => expect(unreadLoaded).toBe(true));

    const results = await axe(container);
    expect(results.violations).toEqual([]);
  });

  it("gates must_change_password accounts before protected DashboardLayout queries/effects/Reverb start in synthetic beta, then mounts full UI after successful change", async () => {
    vi.stubEnv("VITE_SYNTHETIC_BETA", "true");
    const user = userEvent.setup();
    const protectedChildMounted = vi.fn();

    function ProtectedChild() {
      useEffect(() => {
        protectedChildMounted();
      }, []);
      return <h1>Protected Workspace Home</h1>;
    }

    const tempUser = createMockUser({
      email: "assigned@synthetic.local",
      must_change_password: true,
    });
    useAuthStore.getState().setAuth("tok-temp", tempUser);

    server.use(
      http.post("/api/auth/change-password", () =>
        HttpResponse.json({
          token: "tok-fresh",
          user: { ...tempUser, must_change_password: false },
        }),
      ),
    );

    const { container } = renderWithProviders(
      <Routes>
        <Route path="/" element={<DashboardLayout />}>
          <Route index element={<ProtectedChild />} />
        </Route>
      </Routes>,
      { initialRoute: "/" },
    );

    // Only ChangePasswordModal + synthetic beta marker mount; protected shell, queries, and Reverb have not started
    expect(screen.getByTestId("synthetic-beta-notice")).toBeVisible();
    expect(screen.getByRole("dialog", { name: /change your password/i })).toBeVisible();
    expect(screen.queryByRole("heading", { name: /protected workspace home/i })).not.toBeInTheDocument();
    expect(protectedChildMounted).not.toHaveBeenCalled();
    expect(realtimeSpy).not.toHaveBeenCalled();
    expect(presenceSpy).not.toHaveBeenCalled();
    expect(notificationSpy).not.toHaveBeenCalled();

    const results = await axe(container);
    expect(results.violations).toEqual([]);

    // Complete forced password change -> full authenticated shell & Reverb start
    await user.type(screen.getByLabelText("Current Password"), "TempPass123!");
    await user.type(screen.getByLabelText("New Password"), "StrongPass456!");
    await user.type(screen.getByLabelText("Confirm New Password"), "StrongPass456!");
    await user.click(screen.getByRole("button", { name: /change password/i }));

    expect(
      await screen.findByRole("heading", { name: /protected workspace home/i }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("dialog", { name: /change your password/i })).not.toBeInTheDocument();
    expect(protectedChildMounted).toHaveBeenCalledTimes(1);
    expect(realtimeSpy).toHaveBeenCalled();
    expect(presenceSpy).toHaveBeenCalled();
    expect(notificationSpy).toHaveBeenCalled();
  });

  it("shows operator password-assignment notice in UserModal in synthetic beta only", () => {
    const roles = [
      {
        id: 1,
        name: "clinician",
        guard_name: "web",
        permissions: [],
        created_at: "2026-01-01T00:00:00Z",
        updated_at: "2026-01-01T00:00:00Z",
      },
    ];

    vi.stubEnv("VITE_SYNTHETIC_BETA", "true");
    const { unmount } = renderWithProviders(
      <UserModal user={null} roles={roles} onClose={vi.fn()} />,
    );
    expect(screen.getByRole("note", { name: "Synthetic beta environment notice" })).toBeVisible();
    const note = screen.getByRole("note", { name: "" });
    expect(note).toHaveTextContent(/synthetic beta cannot send email/i);
    expect(note).toHaveTextContent(/operator assigns the initial password/i);
    expect(note).toHaveTextContent(/must change this password on first login/i);
    unmount();

    vi.stubEnv("VITE_SYNTHETIC_BETA", "");
    renderWithProviders(
      <UserModal user={null} roles={roles} onClose={vi.fn()} />,
    );
    expect(screen.queryByText(/synthetic beta cannot send email/i)).not.toBeInTheDocument();
    expect(screen.queryByRole("note", { name: "Synthetic beta environment notice" })).not.toBeInTheDocument();
  });

  it("renders read-only AuthProvidersPage and AiProvidersPage with offline notices and disabled controls in synthetic beta", async () => {
    vi.stubEnv("VITE_SYNTHETIC_BETA", "true");
    const user = userEvent.setup();

    server.use(
      http.get("/api/admin/auth-providers", () =>
        HttpResponse.json([
          {
            provider_type: "oidc",
            display_name: "OpenID Connect",
            is_enabled: false,
            priority: 1,
            settings: { issuer_url: "https://idp.example.org" },
          },
        ]),
      ),
      http.get("/api/admin/ai-providers", () =>
        HttpResponse.json([
          {
            provider_type: "openai",
            display_name: "OpenAI",
            is_enabled: false,
            is_active: true,
            model: "gpt-4o",
            settings: { api_key: "sk-redacted" },
          },
        ]),
      ),
    );

    const { unmount } = renderWithProviders(<AuthProvidersPage />);
    expect(screen.getByText(/offline synthetic beta/i)).toBeInTheDocument();
    expect(await screen.findByLabelText("Enable OpenID Connect")).toBeDisabled();

    await user.click(screen.getByRole("button", { name: /view details/i }));
    expect(screen.getByDisplayValue("https://idp.example.org")).toBeDisabled();
    expect(screen.getByRole("button", { name: /save settings/i })).toBeDisabled();
    expect(screen.getByRole("button", { name: /test connection/i })).toBeDisabled();
    unmount();

    renderWithProviders(<AiProvidersPage />);
    expect(screen.getByText(/offline synthetic beta/i)).toBeInTheDocument();
    expect(await screen.findByLabelText("Enable OpenAI")).toBeDisabled();
    expect(screen.getByLabelText("OpenAI model")).toBeDisabled();
    expect(screen.getByLabelText("OpenAI API key")).toBeDisabled();
    expect(screen.getByRole("button", { name: /currently active/i })).toBeDisabled();
    expect(screen.getByRole("button", { name: /test connection/i })).toBeDisabled();
  });

  it("shows the indicator and assigned-account-only guidance on LoginPage while preserving login", async () => {
    vi.stubEnv("VITE_SYNTHETIC_BETA", "true");
    const user = userEvent.setup();
    const mockUser = createMockUser({ email: "tester@synthetic.local" });
    let providersLoaded = false;

    server.use(
      http.get("/api/auth/providers", () => {
        providersLoaded = true;
        return HttpResponse.json({
          oidc_enabled: false,
          oidc_label: "Authentik OpenID Connect",
          oidc_redirect_path: "/api/auth/oidc/redirect",
        });
      }),
      http.post("/api/auth/login", () =>
        HttpResponse.json({
          access_token: "tok-beta",
          user: mockUser,
        }),
      ),
    );

    const { container } = renderWithProviders(<LoginPage />);

    expect(screen.getByText(SYNTHETIC_BETA_LABEL)).toBeVisible();
    expect(screen.queryByRole("link", { name: /create account/i })).not.toBeInTheDocument();
    expect(screen.getByText(/assigned test accounts only/i)).toBeInTheDocument();
    await waitFor(() => expect(providersLoaded).toBe(true));

    const results = await axe(container);
    expect(results.violations).toEqual([]);

    await user.type(screen.getByLabelText("Email"), "tester@synthetic.local");
    await user.type(screen.getByLabelText("Password"), "secret");
    await user.click(screen.getByRole("button", { name: /sign in/i }));

    await waitFor(() => {
      expect(useAuthStore.getState().isAuthenticated).toBe(true);
    });
  });

  it("disables registration submission on RegisterPage and explains assigned accounts only", async () => {
    vi.stubEnv("VITE_SYNTHETIC_BETA", "true");
    const registerSpy = vi.fn();

    server.use(
      http.post("/api/auth/register", () => {
        registerSpy();
        return HttpResponse.json({ data: { message: "should not happen" } });
      }),
    );

    const { container } = renderWithProviders(<RegisterPage />);

    expect(screen.getByText(SYNTHETIC_BETA_LABEL)).toBeVisible();
    expect(screen.getByRole("heading", { name: /assigned test accounts only/i })).toBeInTheDocument();
    expect(screen.getByText(/external email delivery is turned off/i)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /create account/i })).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Full Name")).not.toBeInTheDocument();

    const backLink = screen.getByRole("link", { name: /return to sign in/i });
    expect(backLink).toHaveAttribute("href", "/login");
    expect(registerSpy).not.toHaveBeenCalled();

    const results = await axe(container);
    expect(results.violations).toEqual([]);
  });
});
