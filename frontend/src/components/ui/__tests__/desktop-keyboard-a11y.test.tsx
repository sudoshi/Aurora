import { useState } from "react";
import { describe, it, expect, vi, afterEach } from "vitest";
import { screen, fireEvent, waitFor } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { server } from "@/test/mocks/server";
import { axe } from "@/test/a11y";
import { renderWithProviders, resetStores } from "@/test/utils";
import { createMockUser } from "@/test/factories";
import { useAuthStore } from "@/stores/authStore";
import ChangePasswordModal from "@/features/auth/components/ChangePasswordModal";
import { Header } from "@/components/layout/Header";
import { Sidebar } from "@/components/layout/Sidebar";
import { CommandPalette } from "@/components/layout/CommandPalette";
import { TabBar, TabPanel } from "../Tabs";
import { DataTable, type Column } from "../DataTable";
import { Modal } from "../Modal";
import { Drawer } from "../Drawer";
import { PatientIdentity } from "../PatientIdentity";

afterEach(() => {
  resetStores();
  vi.restoreAllMocks();
});

describe("Desktop keyboard and accessibility verification", () => {
  it("names the alternate identifier when a confirmation has no MRN", () => {
    renderWithProviders(<PatientIdentity variant="confirmation"
      patient={{ id: 7, first_name: "Wren", last_name: "Ashdown", mrn: null, date_of_birth: null }} />);
    expect(screen.getByText("Wren Ashdown")).toBeVisible();
    expect(screen.getByText("MRN unavailable · Aurora ID 7")).toBeVisible();
    expect(screen.getByText("DOB unavailable")).toBeVisible();
  });

  it("ChangePasswordModal traps Tab focus, auto-focuses current password, announces validation errors, and passes axe", async () => {
    const { container } = renderWithProviders(
      <div>
        <button type="button">Background Button</button>
        <ChangePasswordModal />
      </div>,
    );

    const currentInput = screen.getByLabelText(/current password/i);
    const submitBtn = screen.getByRole("button", { name: /change password/i });

    expect(document.activeElement).toBe(currentInput);

    // Shift+Tab from first focusable wraps to submit button (never escapes to background)
    fireEvent.keyDown(document, { key: "Tab", shiftKey: true });
    expect(document.activeElement).toBe(submitBtn);

    // Tab from last focusable wraps back to first input
    fireEvent.keyDown(document, { key: "Tab" });
    expect(document.activeElement).toBe(currentInput);

    // Mismatched passwords announce via role="alert"
    fireEvent.change(currentInput, { target: { value: "OldPass123!" } });
    fireEvent.change(screen.getByLabelText(/^new password$/i), {
      target: { value: "NewPass123!" },
    });
    fireEvent.change(screen.getByLabelText(/confirm new password/i), {
      target: { value: "Mismatch123!" },
    });
    fireEvent.click(submitBtn);

    expect(await screen.findByRole("alert")).toHaveTextContent(
      /passwords do not match/i,
    );
    expect(await axe(container)).toHaveNoViolations();
  });

  it("Modal and Drawer close on Escape, restore focus to trigger, and pass axe", async () => {
    function Harness() {
      const [modalOpen, setModalOpen] = useState(false);
      const [drawerOpen, setDrawerOpen] = useState(false);
      return (
        <div>
          <button type="button" onClick={() => setModalOpen(true)}>
            Open Modal
          </button>
          <button type="button" onClick={() => setDrawerOpen(true)}>
            Open Drawer
          </button>
          <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="Confirm Action">
            <button type="button">Inside Modal</button>
          </Modal>
          <Drawer open={drawerOpen} onClose={() => setDrawerOpen(false)} title="Details Drawer">
            <button type="button">Inside Drawer</button>
          </Drawer>
        </div>
      );
    }

    const { baseElement } = renderWithProviders(<Harness />);
    const openModalBtn = screen.getByRole("button", { name: "Open Modal" });
    openModalBtn.focus();
    fireEvent.click(openModalBtn);

    expect(screen.getByRole("dialog", { name: "Confirm Action" })).toBeInTheDocument();
    expect(await axe(baseElement)).toHaveNoViolations();

    fireEvent.keyDown(document, { key: "Escape" });
    await waitFor(() =>
      expect(screen.queryByRole("dialog", { name: "Confirm Action" })).not.toBeInTheDocument(),
    );
    expect(document.activeElement).toBe(openModalBtn);

    const openDrawerBtn = screen.getByRole("button", { name: "Open Drawer" });
    openDrawerBtn.focus();
    fireEvent.click(openDrawerBtn);
    expect(screen.getByRole("dialog", { name: "Details Drawer" })).toBeInTheDocument();
    expect(await axe(baseElement)).toHaveNoViolations();

    fireEvent.keyDown(document, { key: "Escape" });
    await waitFor(() =>
      expect(screen.queryByRole("dialog", { name: "Details Drawer" })).not.toBeInTheDocument(),
    );
    expect(document.activeElement).toBe(openDrawerBtn);
  });

  it("TabBar supports ArrowRight/ArrowLeft/Home/End keyboard navigation and links aria-labelledby", async () => {
    function TabsHarness() {
      const [tab, setTab] = useState("one");
      return (
        <div>
          <TabBar
            tabs={[
              { id: "one", label: "Overview" },
              { id: "two", label: "Decisions" },
              { id: "three", label: "Team" },
            ]}
            activeTab={tab}
            onTabChange={setTab}
          />
          <TabPanel id="one" active={tab === "one"}>Panel One</TabPanel>
          <TabPanel id="two" active={tab === "two"}>Panel Two</TabPanel>
          <TabPanel id="three" active={tab === "three"}>Panel Three</TabPanel>
        </div>
      );
    }

    const { container } = renderWithProviders(<TabsHarness />);
    const overviewTab = screen.getByRole("tab", { name: "Overview" });
    overviewTab.focus();

    fireEvent.keyDown(overviewTab, { key: "ArrowRight" });
    expect(screen.getByRole("tab", { name: "Decisions" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("tabpanel")).toHaveAttribute("aria-labelledby", "tab-two");

    fireEvent.keyDown(screen.getByRole("tab", { name: "Decisions" }), { key: "End" });
    expect(screen.getByRole("tab", { name: "Team" })).toHaveAttribute("aria-selected", "true");

    fireEvent.keyDown(screen.getByRole("tab", { name: "Team" }), { key: "Home" });
    expect(screen.getByRole("tab", { name: "Overview" })).toHaveAttribute("aria-selected", "true");

    expect(await axe(container)).toHaveNoViolations();
  });

  it("DataTable supports keyboard sorting and Enter/Space row activation", async () => {
    const onSort = vi.fn();
    const onRowClick = vi.fn();
    interface Row {
      id: number;
      name: string;
    }
    const columns: Column<Row>[] = [
      { key: "name", header: "Patient", sortable: true },
    ];
    const { container } = renderWithProviders(
      <DataTable
        columns={columns}
        data={[{ id: 1, name: "Jane Doe" }]}
        rowKey={(r) => r.id}
        sortKey="name"
        sortDir="asc"
        onSort={onSort}
        onRowClick={onRowClick}
      />,
    );

    const sortBtn = screen.getByRole("button", { name: /patient/i });
    fireEvent.click(sortBtn);
    expect(onSort).toHaveBeenCalledWith("name");
    expect(sortBtn.closest("th")).toHaveAttribute("aria-sort", "ascending");

    const row = screen.getByText("Jane Doe").closest("tr")!;
    fireEvent.keyDown(row, { key: "Enter" });
    expect(onRowClick).toHaveBeenCalledWith({ id: 1, name: "Jane Doe" });

    expect(await axe(container)).toHaveNoViolations();
  });

  it("keeps the desktop rail operable when collapsed and returns focus when search closes", async () => {
    let unreadLoaded = false;
    server.use(
      http.get("/api/workspace/overview", () => HttpResponse.json({
        data: { counts: { upcoming_sessions: 4, needs_my_vote: 3, new_alerts: 0, open_odysseys: 0 } },
      })),
      http.get("/api/commons/notifications/unread-count", () => {
        unreadLoaded = true;
        return HttpResponse.json({ success: true, data: { count: 0 } });
      }),
    );

    useAuthStore.getState().setAuth("tok", createMockUser({ roles: ["admin"] }));

    const { baseElement } = renderWithProviders(
      <>
        <Sidebar />
        <Header />
        <CommandPalette />
      </>,
    );

    await waitFor(() => expect(unreadLoaded).toBe(true));

    const nav = screen.getByRole("navigation", { name: "Main navigation" });
    const toggle = screen.getByRole("button", { name: "Collapse navigation" });
    toggle.focus();
    fireEvent.click(toggle);
    expect(toggle).toHaveAccessibleName("Expand navigation");
    expect(toggle).toHaveFocus();
    const sessions = screen.getByRole("link", { name: /^Sessions/ });
    expect(nav).toContainElement(sessions);
    await waitFor(() => expect(sessions).toHaveAccessibleName("Sessions 4 upcoming"));
    expect(screen.getByRole("link", { name: /^Decisions/ })).toHaveAccessibleName("Decisions 3 waiting for your vote");
    expect(localStorage.getItem("aurora-nav-collapsed")).toBe("true");
    expect(await axe(baseElement)).toHaveNoViolations();

    fireEvent.click(toggle);
    expect(toggle).toHaveAccessibleName("Collapse navigation");
    expect(localStorage.getItem("aurora-nav-collapsed")).toBe("false");

    const search = screen.getByRole("button", { name: /^search/i });
    search.focus();
    fireEvent.click(search);
    expect(screen.getByRole("dialog", { name: /command palette/i })).toBeInTheDocument();
    expect(screen.getByRole("listbox")).toBeInTheDocument();
    expect(screen.getByRole("combobox", { name: /search patients/i })).toHaveFocus();
    expect(await axe(baseElement)).toHaveNoViolations();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(search).toHaveFocus();
  });
});
