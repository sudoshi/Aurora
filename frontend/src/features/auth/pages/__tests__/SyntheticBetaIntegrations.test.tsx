import { describe, it, expect, afterEach, vi } from "vitest";
import { screen } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { server } from "@/test/mocks/server";
import { renderWithProviders, resetStores } from "@/test/utils";
import { useAuthStore } from "@/stores/authStore";
import { AbbyDecisionDraft } from "@/features/abby-ai/components/AbbyDecisionDraft";
import { ImagingStudiesTab } from "@/features/imaging/components/ImagingStudiesTab";
import { ClinVarPanel } from "@/features/genomics/components/ClinVarPanel";
import { MmeMatchesPanel } from "@/features/matchmaker/components/MmeMatchesPanel";

describe("VITE_SYNTHETIC_BETA disconnected external controls", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    resetStores();
    server.resetHandlers();
  });

  it("disables external draft, Orthanc indexing, ClinVar sync, and Matchmaker peer search with explanatory notices in synthetic beta", async () => {
    vi.stubEnv("VITE_SYNTHETIC_BETA", "true");

    server.use(
      http.get("/api/imaging/studies", () =>
        HttpResponse.json({
          data: [],
          total: 0,
          current_page: 1,
          last_page: 1,
          per_page: 25,
        }),
      ),
      http.get("/api/genomics/clinvar/status", () =>
        HttpResponse.json({
          data: {
            sync_available: false,
            total_variants: 100,
            pathogenic_count: 20,
            last_sync: null,
            last_sync_papu: false,
          },
        }),
      ),
      http.get("/api/odysseys/4/mme-matches", () =>
        HttpResponse.json({ data: [] }),
      ),
    );

    // 1. Draft with Abby disabled with note
    const { unmount: u1 } = renderWithProviders(<AbbyDecisionDraft caseId={3} />);
    expect(screen.getByRole("button", { name: /draft with abby/i })).toBeDisabled();
    expect(screen.getByRole("note")).toHaveTextContent(/synthetic beta/i);
    u1();

    // 2. Orthanc DICOMweb index disabled with note
    const { unmount: u2 } = renderWithProviders(<ImagingStudiesTab />);
    expect(screen.getByRole("button", { name: /queue dicomweb index/i })).toBeDisabled();
    expect(screen.getByRole("note")).toHaveTextContent(/orthanc dicomweb/i);
    u2();

    // 3. External ClinVar sync disabled with note (P/LP Only sync button removed)
    const { unmount: u3 } = renderWithProviders(<ClinVarPanel />);
    expect(screen.queryByRole("button", { name: /p\/lp only/i })).not.toBeInTheDocument();
    expect(await screen.findByRole("note")).toHaveTextContent(/not connected to NCBI/i);
    expect(screen.getByRole("button", { name: /full sync/i })).toBeDisabled();
    u3();

    // 4. Remote Matchmaker Exchange search disabled with note
    renderWithProviders(<MmeMatchesPanel odysseyId={4} />);
    expect(
      screen.getByRole("button", { name: /search matchmaker exchange/i }),
    ).toBeDisabled();
    expect(screen.getByRole("note")).toHaveTextContent(/matchmaker exchange/i);
  });

  it("enables drafting and says where questions go once a model is connected", () => {
    vi.stubEnv("VITE_SYNTHETIC_BETA", "true");
    vi.stubEnv("VITE_AI_CONNECTED", "true");
    renderWithProviders(<AbbyDecisionDraft caseId={3} />);
    expect(screen.getByRole("button", { name: /draft with abby/i })).toBeEnabled();
    expect(screen.getByRole("note", { name: "Where your questions go" })).toHaveTextContent(/sent to Google/);
  });

  it("keeps external integration triggers enabled in standard builds", () => {
    vi.stubEnv("VITE_SYNTHETIC_BETA", "");
    useAuthStore.getState().setAuth("tok", {
      id: 1,
      name: "Admin Operator",
      email: "admin@example.com",
      phone: null,
      avatar: null,
      phone_number: null,
      job_title: null,
      department: null,
      organization: null,
      bio: null,
      must_change_password: false,
      is_active: true,
      last_login_at: null,
      roles: ["admin"],
      permissions: [],
      created_at: "2026-01-01T00:00:00Z",
      updated_at: "2026-01-01T00:00:00Z",
    });

    server.use(
      http.get("/api/imaging/studies", () =>
        HttpResponse.json({
          data: [],
          total: 0,
          current_page: 1,
          last_page: 1,
          per_page: 25,
        }),
      ),
      http.get("/api/genomics/clinvar/status", () =>
        HttpResponse.json({
          data: {
            total_variants: 100,
            pathogenic_count: 20,
            last_sync: null,
            last_sync_papu: false,
          },
        }),
      ),
      http.get("/api/odysseys/4/mme-matches", () =>
        HttpResponse.json({ data: [] }),
      ),
    );

    const { unmount: u1 } = renderWithProviders(<AbbyDecisionDraft caseId={3} />);
    expect(screen.getByRole("button", { name: /draft with abby/i })).toBeEnabled();
    u1();

    const { unmount: u2 } = renderWithProviders(<ImagingStudiesTab />);
    expect(screen.getByRole("button", { name: /queue dicomweb index/i })).toBeEnabled();
    u2();

    const { unmount: u3 } = renderWithProviders(<ClinVarPanel />);
    expect(screen.getByRole("button", { name: /full sync/i })).toBeEnabled();
    u3();

    renderWithProviders(<MmeMatchesPanel odysseyId={4} />);
    expect(
      screen.getByRole("button", { name: /search matchmaker exchange/i }),
    ).toBeEnabled();
  });
});
