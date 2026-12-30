import { describe, it, expect, afterEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { server } from "@/test/mocks/server";
import { renderWithProviders, resetStores } from "@/test/utils";
import { axe } from "@/test/a11y";
import LoginPage from "@/features/auth/pages/LoginPage";
import RegisterPage from "@/features/auth/pages/RegisterPage";
import OidcCallbackPage from "@/features/auth/pages/OidcCallbackPage";
import ChangePasswordModal from "@/features/auth/components/ChangePasswordModal";

describe("a11y: auth surfaces", () => {
  afterEach(() => {
    document.documentElement.dataset.theme = "night";
    localStorage.removeItem("aurora-theme");
    resetStores();
    server.resetHandlers();
  });

  it("LoginPage has no detectable a11y violations", async () => {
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
    );

    const { container } = renderWithProviders(<LoginPage />);
    await waitFor(() => expect(providersLoaded).toBe(true));
    expect(await axe(container)).toHaveNoViolations();
  });

  it("RegisterPage has no detectable a11y violations", async () => {
    const { container } = renderWithProviders(<RegisterPage />);
    expect(await axe(container)).toHaveNoViolations();
  });

  it("OidcCallbackPage error state has no detectable a11y violations", async () => {
    const { container } = renderWithProviders(<OidcCallbackPage />, {
      initialRoute: "/auth/callback",
    });
    expect(await screen.findByRole("alert")).toBeInTheDocument();
    expect(await axe(container)).toHaveNoViolations();
  });

  it("ChangePasswordModal has no detectable a11y violations and traps Tab focus", async () => {
    const user = userEvent.setup();
    const { container } = render(<ChangePasswordModal />);
    expect(await axe(container)).toHaveNoViolations();

    const currentInput = screen.getByLabelText("Current Password");
    expect(currentInput).toHaveFocus();

    const submitBtn = screen.getByRole("button", { name: /change password/i });
    await user.keyboard("{Shift>}{Tab}{/Shift}");
    expect(submitBtn).toHaveFocus();

    await user.keyboard("{Tab}");
    expect(currentInput).toHaveFocus();
  });
});
