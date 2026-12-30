import { describe, it, expect, afterEach } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { axe } from "vitest-axe";
import { server } from "@/test/mocks/server";
import { renderWithProviders, resetStores } from "@/test/utils";
import { useAuthStore } from "@/stores/authStore";
import { createMockUser } from "@/test/factories";
import SettingsPage from "../pages/SettingsPage";

describe("SettingsPage accessibility, switch labels, and error states", () => {
  afterEach(() => {
    resetStores();
    server.resetHandlers();
  });

  it("labels all Profile fields properly, navigates tabs by keyboard, and passes axe", async () => {
    const user = userEvent.setup();
    useAuthStore.getState().setAuth(
      "tok",
      createMockUser({
        name: "Dr. Ada Lovelace",
        email: "ada@aurora.local",
        department: "Oncology",
        bio: "Precision genomics lead",
      }),
    );

    server.use(
      http.get("/api/user/notification-preferences", () =>
        HttpResponse.json({
          notification_email: false,
          notification_sms: false,
          phone_number: null,
          notification_preferences: {
            analysis_completed: true,
            analysis_failed: true,
            case_reviewed: true,
            study_completed: true,
            daily_digest: true,
            daily_digest_mode: "always",
          },
        }),
      ),
    );

    const { container } = renderWithProviders(<SettingsPage />, {
      initialRoute: "/settings",
    });

    // All Profile fields are accessible by their explicit <label htmlFor>
    expect(screen.getByLabelText(/^name/i)).toHaveValue("Dr. Ada Lovelace");
    expect(screen.getByLabelText(/^phone$/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/^job title$/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/^department$/i)).toHaveValue("Oncology");
    expect(screen.getByLabelText(/^organization$/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/^bio$/i)).toHaveValue("Precision genomics lead");

    expect((await axe(container)).violations).toEqual([]);

    // Keyboard navigation from Profile -> Account & Security -> Notifications
    const profileTab = screen.getByRole("tab", { name: /^profile$/i });
    profileTab.focus();
    await user.keyboard("{End}");

    const notifTab = screen.getByRole("tab", { name: /^notifications$/i });
    expect(notifTab).toHaveAttribute("aria-selected", "true");

    // Both notification switches have clear accessible names and delivery-disabled guidance stays intact
    const emailSwitch = await screen.findByRole("switch", {
      name: /^email notifications$/i,
    });
    const smsSwitch = screen.getByRole("switch", {
      name: /^sms notifications$/i,
    });
    expect(emailSwitch).toHaveAttribute("aria-checked", "false");
    expect(smsSwitch).toHaveAttribute("aria-checked", "false");
    expect(
      screen.getByText(/external delivery disabled in beta/i),
    ).toBeInTheDocument();

    expect((await axe(container)).violations).toEqual([]);

    // Appearance tab offers distinct Obsidian (Night) and Ceramic (Day) previews and passes axe
    await user.click(screen.getByRole("tab", { name: /^appearance$/i }));
    expect(screen.getByRole("radio", { name: /night/i })).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: /day/i })).toBeInTheDocument();
    expect(screen.getByText("Obsidian")).toBeInTheDocument();
    expect(screen.getByText("Ceramic")).toBeInTheDocument();
    expect((await axe(container)).violations).toEqual([]);

    // Account & Security tab passes axe
    await user.click(screen.getByRole("tab", { name: /^account & security$/i }));
    expect(screen.getByLabelText("Current password")).toBeInTheDocument();
    expect((await axe(container)).violations).toEqual([]);
  });

  it("degrades visibly with role='alert' on notification load and save errors", async () => {
    const user = userEvent.setup();
    useAuthStore.getState().setAuth("tok", createMockUser());

    let shouldFailLoad = true;
    server.use(
      http.get("/api/user/notification-preferences", () => {
        if (shouldFailLoad) {
          return HttpResponse.json(
            { message: "Preferences service unavailable" },
            { status: 503 },
          );
        }
        return HttpResponse.json({
          notification_email: false,
          notification_sms: false,
          phone_number: null,
          notification_preferences: {
            analysis_completed: true,
            analysis_failed: true,
            case_reviewed: true,
            study_completed: true,
            daily_digest: true,
            daily_digest_mode: "always",
          },
        });
      }),
      http.put("/api/user/notification-preferences", () =>
        HttpResponse.json(
          { message: "Unable to persist notification preferences" },
          { status: 500 },
        ),
      ),
    );

    renderWithProviders(<SettingsPage />, {
      initialRoute: "/settings?tab=notifications",
    });

    // Load error is visibly surfaced with role="alert" and Retry button
    const loadAlert = await screen.findByRole("alert");
    expect(loadAlert).toHaveTextContent(/failed to load notification preferences/i);

    // Retry succeeds and loads switches
    shouldFailLoad = false;
    await user.click(screen.getByRole("button", { name: /retry/i }));

    const emailSwitch = await screen.findByRole("switch", {
      name: /^email notifications$/i,
    });
    await user.click(emailSwitch);
    expect(emailSwitch).toHaveAttribute("aria-checked", "true");

    // Save error degrades visibly with role="alert"
    await user.click(screen.getByRole("button", { name: /save preferences/i }));
    await waitFor(() => {
      const alerts = screen.getAllByRole("alert");
      expect(
        alerts.some((el) =>
          /unable to persist notification preferences/i.test(el.textContent ?? ""),
        ),
      ).toBe(true);
    });
  });
});
