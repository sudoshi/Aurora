import { describe, it, expect, afterEach, vi } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { server } from "@/test/mocks/server";
import { renderWithProviders, resetStores } from "@/test/utils";
import { useUiStore } from "@/stores/uiStore";
import { QueryErrorState } from "../QueryErrorState";
import { CommandPalette } from "@/components/layout/CommandPalette";
import { NotificationBell } from "@/features/commons/components/sidebar/NotificationBell";
import RareDiseaseWorklistPage from "@/features/rare-disease/pages/RareDiseaseWorklistPage";
import KbAlertWorklistPage from "@/features/reanalysis/pages/KbAlertWorklistPage";

describe("W12-T02 explicit error, empty, loading states and bounded retry", () => {
  afterEach(() => {
    resetStores();
    server.resetHandlers();
  });

  it("QueryErrorState bounds manual retries to maxRetries and reveals exhaustion guidance", async () => {
    const user = userEvent.setup();
    const onRetry = vi.fn();

    renderWithProviders(
      <QueryErrorState
        message="Unable to load records."
        onRetry={onRetry}
        maxRetries={2}
      />,
    );

    expect(screen.getByRole("alert")).toHaveTextContent(/unable to load records/i);
    await user.click(screen.getByRole("button", { name: /retry/i }));
    await user.click(screen.getByRole("button", { name: /retry/i }));

    expect(onRetry).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole("button", { name: /retry/i })).not.toBeInTheDocument();
    expect(screen.getByText(/retry limit reached \(2 attempts\)/i)).toBeInTheDocument();
  });

  it("CommandPalette surfaces safe search error with Retry when /search fails without hiding navigation", async () => {
    const user = userEvent.setup();
    let searchCalls = 0;

    server.use(
      http.get("/api/search", () => {
        searchCalls += 1;
        if (searchCalls === 1) {
          return HttpResponse.json(
            { message: "SQLSTATE[42P01] internal stack detail" },
            { status: 500 },
          );
        }
        return HttpResponse.json({
          data: {
            results: [
              {
                type: "patient",
                id: "7",
                title: "Elena Vance",
                subtitle: "MRN-007",
                url: "/profiles/7",
              },
            ],
          },
        });
      }),
    );

    useUiStore.getState().setCommandPaletteOpen(true);
    renderWithProviders(<CommandPalette />);

    const input = screen.getByPlaceholderText(/find a patient, case, session/i);
    await user.type(input, "Elena");

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(/live search is temporarily unavailable/i);
    expect(alert).not.toHaveTextContent(/SQLSTATE/i);

    await user.click(screen.getByRole("button", { name: /retry/i }));
    expect(await screen.findByText("Elena Vance")).toBeInTheDocument();
  });

  it("NotificationBell distinguishes error state with Retry instead of falsely showing No notifications yet", async () => {
    const user = userEvent.setup();
    server.use(
      http.get("/api/commons/notifications/unread-count", () =>
        HttpResponse.json({ data: { count: 0 } }),
      ),
      http.get("/api/commons/notifications", () =>
        HttpResponse.json({ message: "Internal database exception" }, { status: 500 }),
      ),
    );

    renderWithProviders(<NotificationBell />);
    await user.click(screen.getByRole("button", { name: /notifications/i }));

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(/unable to load notifications/i);
    expect(alert).not.toHaveTextContent(/database exception/i);
    expect(screen.queryByText(/no notifications yet/i)).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /retry/i })).toBeInTheDocument();
  });

  it("RareDiseaseWorklistPage and KbAlertWorklistPage render safe error + Retry instead of empty states on 500", async () => {
    server.use(
      http.get("/api/odysseys", () =>
        HttpResponse.json({ message: "Internal trace" }, { status: 500 }),
      ),
      http.get("/api/kb-alerts", () =>
        HttpResponse.json({ message: "Internal trace" }, { status: 500 }),
      ),
    );

    const { unmount } = renderWithProviders(<RareDiseaseWorklistPage />);
    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent(/unable to load rare-disease odysseys/i);
    });
    expect(screen.queryByText(/no odysseys yet/i)).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /retry/i })).toBeInTheDocument();
    unmount();

    renderWithProviders(<KbAlertWorklistPage />);
    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent(/unable to load reanalysis alerts/i);
    });
    expect(screen.queryByText(/no reanalysis alerts/i)).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /retry/i })).toBeInTheDocument();
  });
});
