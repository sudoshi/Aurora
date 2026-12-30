import { describe, it, expect, afterEach, vi } from "vitest";
import { screen, fireEvent } from "@testing-library/react";
import { Route, Routes } from "react-router-dom";
import { http, HttpResponse } from "msw";
import { server } from "@/test/mocks/server";
import { renderWithProviders, resetStores } from "@/test/utils";
import OdysseyDetailPage from "../OdysseyDetailPage";

vi.mock("@/features/reanalysis/components/ReanalysisAlertsPanel", () => ({
  ReanalysisAlertsPanel: () => <div data-testid="reanalysis-panel" />,
}));

vi.mock("@/features/matchmaker/components/MmeMatchesPanel", () => ({
  MmeMatchesPanel: () => <div data-testid="mme-panel" />,
}));

afterEach(() => {
  resetStores();
  server.resetHandlers();
});

describe("OdysseyDetailPage error handling for add, transition, and export", () => {
  it("withholds the import and clinical workspace when the linked record is inconsistent", async () => {
    server.use(http.get("/api/odysseys/12", () => HttpResponse.json({
      success: true,
      data: { odyssey: { id: 12, patient_id: 5, patient: { id: 6 }, title: "Another record" }, allowed_transitions: [] },
    })));
    renderWithProviders(
      <Routes><Route path="/odysseys/:id" element={<OdysseyDetailPage />} /></Routes>,
      { initialRoute: "/odysseys/12" },
    );
    expect(await screen.findByText("Could not load this odyssey.")).toBeVisible();
    expect(screen.queryByText("Another record")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Import Phenopacket" })).not.toBeInTheDocument();
  });

  it("surfaces accessible alerts when phenotype add, status transition, and phenopacket export fail", async () => {
    server.use(
      http.get("/api/odysseys/12", () =>
        HttpResponse.json({
          success: true,
          data: {
            odyssey: {
              id: 12,
              patient_id: 5,
              title: "Undiagnosed Epilepsy",
              status: "phenotyping",
              progress_status: "in_progress",
              referral_reason: "Refractory seizures",
              patient: { id: 5, first_name: "Maya", last_name: "Lin", mrn: "MRN-5" },
              transitions: [],
            },
            allowed_transitions: ["testing"],
          },
        }),
      ),
      http.get("/api/odysseys/12/phenotypes", () =>
        HttpResponse.json({ success: true, data: [] }),
      ),
      http.get("/api/hpo/search", () =>
        HttpResponse.json({
          success: true,
          data: [{ id: "HP:0001250", label: "Seizure", definition: null, synonyms: [] }],
        }),
      ),
      http.post("/api/odysseys/12/phenotypes", () =>
        HttpResponse.json(
          { message: "Phenotype HP:0001250 is already recorded on this odyssey." },
          { status: 422 },
        ),
      ),
      http.post("/api/odysseys/12/transition", () =>
        HttpResponse.json(
          { message: "At least one phenotype is required before advancing to testing." },
          { status: 422 },
        ),
      ),
      http.get("/api/odysseys/12/phenopacket", () =>
        HttpResponse.json({ message: "Export failed" }, { status: 500 }),
      ),
    );

    renderWithProviders(
      <Routes>
        <Route path="/odysseys/:id" element={<OdysseyDetailPage />} />
      </Routes>,
      { initialRoute: "/odysseys/12" },
    );

    expect(
      await screen.findByRole("heading", { level: 1, name: "Undiagnosed Epilepsy" }),
    ).toBeInTheDocument();

    // 1. Transition error surfaces 422 server validation message
    fireEvent.click(screen.getByRole("button", { name: /^testing$/i }));
    expect(
      await screen.findByText(/at least one phenotype is required before advancing/i),
    ).toBeInTheDocument();

    // 2. Phenopacket export error surfaces alert
    fireEvent.click(screen.getByRole("button", { name: /export phenopacket/i }));
    expect(
      await screen.findByText(/unable to export phenopacket right now/i),
    ).toBeInTheDocument();

    // 3. Phenotype add error surfaces 422 message and keeps selected term for retry
    const hpoInput = screen.getByRole("combobox", { name: /hpo term/i });
    fireEvent.change(hpoInput, { target: { value: "seizure" } });
    fireEvent.click(await screen.findByRole("option", { name: /Seizure/ }));
    fireEvent.click(screen.getByRole("button", { name: /add phenotype/i }));

    expect(
      await screen.findByText(/phenotype hp:0001250 is already recorded/i),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /add phenotype/i })).toBeInTheDocument();
  });
});
