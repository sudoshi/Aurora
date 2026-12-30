import { afterEach, describe, expect, it } from "vitest";
import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HttpResponse } from "msw";
import { localIso, route } from "@/test/api";
import { server } from "@/test/mocks/server";
import { renderWithProviders, resetStores } from "@/test/utils";
import type { SystemHealthService } from "../api/adminApi";
import SystemHealthPage from "../pages/SystemHealthPage";

const checked_at = localIso(2026, 5, 2, 14, 30);
const db: SystemHealthService = { key: "database", name: "Database", status: "healthy", message: "Connected." };
const queue: SystemHealthService = { key: "queue", name: "Queue", status: "degraded", message: "12 failed jobs." };
const sync: SystemHealthService = { key: "clinvar_sync", name: "ClinVar", status: "healthy", message: "Synced 3.2041666 days ago", details: { last_sync: localIso(2026, 5, 1, 6, 0), count: 2450000 } };
const never: SystemHealthService = { key: "oncokb_sync", name: "OncoKB", status: "unknown", message: "Never synced.", details: { count: 0, last_sync: null } };

const health = (...services: SystemHealthService[]) => route("get", "/api/admin/system-health", () => HttpResponse.json({ services, checked_at }));

describe("SystemHealthPage", () => {
  afterEach(() => { resetStores(); server.resetHandlers(); });

  it("counts only degraded and down services as needing attention", async () => {
    health(db, queue, sync, never);
    renderWithProviders(<SystemHealthPage />);
    expect(await screen.findByText(/^1 of 4 services need attention\. Checked May 2, 2026, 2:30 PM/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Database/ })).toHaveTextContent("Running");
    expect(screen.getByRole("button", { name: /ClinVar/ })).toHaveTextContent("Last synced May 1, 2026, 6:00 AM, 2,450,000 recordsUp to date");
    expect(screen.getByRole("button", { name: /OncoKB/ })).toHaveTextContent("Never synced.No data yet");
  });

  it("formats each kind of measurement in the detail drawer", async () => {
    const user = userEvent.setup();
    health(db);
    route("get", "/api/admin/system-health/database", () => HttpResponse.json({
      service: { ...db, message: "Connected in 3 ms." }, checked_at,
      metrics: { size_mb: 1234.567, replica: false, schemas: ["app", "clinical"], extensions: [], started_at: localIso(2026, 4, 30, 7, 0), pool: { in_use: 5, mode: "" }, empty: null },
    }));
    renderWithProviders(<SystemHealthPage />);
    expect(await screen.findByText(/^Every service is running/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Database/ }));
    const drawer = within(screen.getByRole("dialog", { name: "Database" }));
    expect(await drawer.findByText("Connected in 3 ms.")).toBeInTheDocument();
    const value = (term: string) => drawer.getByText(term).nextElementSibling;
    expect(value("Size mb")).toHaveTextContent("1,234.6");
    expect(value("Replica")).toHaveTextContent("No");
    expect(value("Schemas")).toHaveTextContent("app, clinical");
    expect(value("Extensions")).toHaveTextContent("None");
    expect(value("Started at")).toHaveTextContent("Apr 30, 2026, 7:00 AM");
    expect(value("In use")).toHaveTextContent("5");
    expect(value("Mode")).toHaveTextContent("Not set");
    expect(drawer.queryByText("Empty")).not.toBeInTheDocument();
    await user.click(drawer.getByRole("button", { name: "Close" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("checks again on request, and reports a failure in the drawer", async () => {
    const user = userEvent.setup();
    const calls = health(queue);
    route("get", "/api/admin/system-health/queue", () => HttpResponse.json({}, { status: 500 }));
    renderWithProviders(<SystemHealthPage />);
    await user.click(await screen.findByRole("button", { name: /Queue/ }));
    expect(await screen.findByText("The details did not load.")).toBeInTheDocument();
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Check now" }));
    expect(await screen.findByRole("button", { name: "Check now" })).toBeEnabled();
    expect(calls).toHaveLength(2);
  });
});
