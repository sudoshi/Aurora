import { afterEach, describe, expect, it } from "vitest";
import { act, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { Route, Routes } from "react-router-dom";
import { server } from "@/test/mocks/server";
import { renderWithProviders, resetStores } from "@/test/utils";
import CaseListPage from "../CaseListPage";

const row = (id: number, title: string) => ({
  id, title, specialty: "oncology", urgency: "routine", status: "active", patient_id: null, case_type: "tumor_board",
  clinical_question: null, summary: null, created_by: 1, scheduled_at: null, closed_at: null,
  created_at: "2026-06-01T00:00:00Z", updated_at: "2026-06-10T00:00:00Z",
});

afterEach(() => { resetStores(); server.resetHandlers(); });

describe("CaseListPage", () => {
  it("opens a result clicked before the search has settled, and stays there", async () => {
    server.use(
      http.get("/api/cases", () => HttpResponse.json({ success: true, message: "ok", data: [row(5, "Valve review")], meta: { total: 1, page: 1, per_page: 25, last_page: 1 } })),
      http.get("/api/workspace/patients", () => HttpResponse.json({ success: true, message: "ok", data: [] })),
    );
    renderWithProviders(<Routes><Route path="/cases" element={<CaseListPage />} /><Route path="/cases/:id" element={<h1>Case page</h1>} /></Routes>, { initialRoute: "/cases" });
    const link = await screen.findByRole("link", { name: "Valve review" });
    const user = userEvent.setup();
    await user.type(screen.getByLabelText("Search cases"), "valve");
    await user.click(link.isConnected ? link : screen.getByRole("link", { name: "Valve review" }));
    expect(await screen.findByRole("heading", { name: "Case page" })).toBeInTheDocument();
    await act(() => new Promise((resolve) => setTimeout(resolve, 400)));
    expect(screen.getByRole("heading", { name: "Case page" })).toBeInTheDocument();
  });

  it("sends one request for a typed word", async () => {
    const searches: (string | null)[] = [];
    server.use(
      http.get("/api/cases", ({ request }) => { searches.push(new URL(request.url).searchParams.get("search")); return HttpResponse.json({ success: true, message: "ok", data: [row(5, "Valve review")], meta: { total: 1, page: 1, per_page: 25, last_page: 1 } }); }),
      http.get("/api/workspace/patients", () => HttpResponse.json({ success: true, message: "ok", data: [] })),
    );
    renderWithProviders(<Routes><Route path="/cases" element={<CaseListPage />} /></Routes>, { initialRoute: "/cases" });
    await screen.findByRole("link", { name: "Valve review" });
    await userEvent.type(screen.getByLabelText("Search cases"), "valve");
    await act(() => new Promise((resolve) => setTimeout(resolve, 500)));
    expect(searches).toEqual([null, "valve"]);
  });
});
