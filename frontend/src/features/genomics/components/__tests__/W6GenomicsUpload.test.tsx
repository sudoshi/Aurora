import { describe, it, expect, afterEach, vi } from "vitest";
import { act, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { Route, Routes } from "react-router-dom";
import { axe } from "vitest-axe";
import { server } from "@/test/mocks/server";
import { renderWithProviders, resetStores } from "@/test/utils";
import { useAuthStore } from "@/stores/authStore";
import { createMockUser } from "@/test/factories";
import apiClient from "@/lib/api-client";
import { UploadDialog } from "../UploadDialog";
import GenomicsPage from "../../pages/GenomicsPage";
import UploadDetailPage from "../../pages/UploadDetailPage";

function makeUpload(overrides: Record<string, unknown> = {}) {
  return {
    id: 42,
    source_id: 42,
    created_by: 1,
    uploaded_by: 1,
    filename: "report.fhir.json.gz",
    file_format: "fhir_genomics",
    file_size_bytes: 2048,
    status: "review",
    genome_build: null,
    sample_id: "SMP-1",
    total_variants: 4,
    mapped_variants: 1,
    unmapped_variants: 3,
    review_required: 3,
    error_message: null,
    parsed_at: "2026-12-29T10:00:00Z",
    imported_at: null,
    created_at: "2026-12-29T09:59:00Z",
    updated_at: "2026-12-29T10:00:00Z",
    ...overrides,
  };
}

describe("W6 Genomics upload UI, review status, and 403 delete handling", () => {
  afterEach(() => {
    resetStores();
    server.resetHandlers();
  });

  it("offers FHIR Genomics (.json, .json.gz), defaults Genome Build to Unknown, and omits genome_build when Unknown", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    let capturedForm: FormData | null = null;

    const postSpy = vi.spyOn(apiClient, "post").mockImplementationOnce(async (_url, body) => {
      capturedForm = body as FormData;
      return { data: { data: makeUpload() } };
    });

    renderWithProviders(<UploadDialog onClose={onClose} />);

    // Offers FHIR Genomics with .json and .json.gz
    expect(screen.getByText("FHIR Genomics")).toBeInTheDocument();
    expect(screen.getByText(".json, .json.gz")).toBeInTheDocument();

    // Genome build defaults to Unknown ("") with GRCh37 and GRCh38 options
    const buildSelect = screen.getByLabelText("Genome build") as HTMLSelectElement;
    expect(buildSelect.value).toBe("");
    const optionValues = Array.from(buildSelect.options).map((o) => o.value);
    expect(optionValues).toEqual(["", "GRCh37", "GRCh38"]);

    // Auto-selects fhir_genomics for .json.gz file
    const fileInput = screen.getByLabelText("Variant file");
    const gzFile = new File(["{}"], "bundle.json.gz", { type: "application/gzip" });
    await user.upload(fileInput, gzFile);

    const fhirBtn = screen.getByRole("button", { name: /fhir genomics/i });
    expect(fhirBtn).toHaveAttribute("aria-pressed", "true");

    await user.click(screen.getByRole("button", { name: /upload & parse/i }));

    await waitFor(() => {
      expect(onClose).toHaveBeenCalled();
    });
    expect(postSpy).toHaveBeenCalledWith(
      "/genomics/uploads",
      expect.any(FormData),
      expect.anything(),
    );
    expect(capturedForm).toBeInstanceOf(FormData);
    expect(capturedForm!.get("file_format")).toBe("fhir_genomics");
    expect(capturedForm!.has("genome_build")).toBe(false);
    postSpy.mockRestore();
  });

  it("sends selected GRCh37 genome_build when chosen explicitly", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    let capturedForm: FormData | null = null;

    const postSpy = vi.spyOn(apiClient, "post").mockImplementationOnce(async (_url, body) => {
      capturedForm = body as FormData;
      return { data: { data: makeUpload({ genome_build: "GRCh37" }) } };
    });

    renderWithProviders(<UploadDialog onClose={onClose} />);

    const fileInput = screen.getByLabelText("Variant file");
    await user.upload(fileInput, new File(["{}"], "bundle.json", { type: "application/json" }));
    await user.selectOptions(screen.getByLabelText("Genome build"), "GRCh37");
    await user.click(screen.getByRole("button", { name: /upload & parse/i }));

    await waitFor(() => {
      expect(onClose).toHaveBeenCalled();
    });
    expect(capturedForm).toBeInstanceOf(FormData);
    expect(capturedForm!.get("file_format")).toBe("fhir_genomics");
    expect(capturedForm!.get("genome_build")).toBe("GRCh37");
    postSpy.mockRestore();
  });

  it("disables delete for non-owner and surfaces 403 error alert when delete is rejected", async () => {
    const user = userEvent.setup();

    server.use(
      http.get("/api/genomics/stats", () =>
        HttpResponse.json({
          data: {
            total_uploads: 2,
            total_variants: 4,
            mapped_variants: 1,
            review_required: 3,
            uploads_by_status: { review: 2 },
            top_genes: {},
          },
        }),
      ),
      http.get("/api/genomics/uploads", () =>
        HttpResponse.json({
          data: [
            makeUpload({ id: 10, filename: "other-user.json.gz", uploaded_by: 99, created_by: 99 }),
            makeUpload({ id: 11, filename: "mine.json.gz", uploaded_by: 5, created_by: 5 }),
          ],
          meta: { page: 1, per_page: 20, total: 2, last_page: 1 },
        }),
      ),
      http.delete("/api/genomics/uploads/11", () =>
        HttpResponse.json(
          { message: "Only the uploader or an administrator can delete this upload" },
          { status: 403 },
        ),
      ),
    );

    useAuthStore.getState().setAuth(
      "tok-clinician",
      createMockUser({ id: 5, roles: ["clinician"] }),
    );

    renderWithProviders(<GenomicsPage />, { initialRoute: "/genomics?tab=uploads" });

    const otherDeleteBtn = await screen.findByRole("button", {
      name: /delete other-user\.json\.gz/i,
    });
    expect(otherDeleteBtn).toBeDisabled();

    // Renders review status badge and Unknown genome build
    expect(screen.getAllByText("Review").length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText("Unknown").length).toBeGreaterThanOrEqual(1);

    // Triggering a 403 delete displays a clear alert and closes the modal
    const ownDeleteBtn = screen.getByRole("button", {
      name: /delete mine\.json\.gz/i,
    });
    expect(ownDeleteBtn).not.toBeDisabled();
    await user.click(ownDeleteBtn);
    await user.click(screen.getByRole("button", { name: /^delete$/i }));

    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent(
        /only the uploader or an administrator can delete this upload/i,
      );
    });
  });

  it("renders status review guidance and keeps Import to OMOP gated on UploadDetailPage", async () => {
    server.use(
      http.get("/api/genomics/uploads/42", () =>
        HttpResponse.json({
          data: makeUpload({
            id: 42,
            status: "review",
            genome_build: null,
            review_required: 3,
          }),
        }),
      ),
      http.get("/api/genomics/variants", () =>
        HttpResponse.json({
          data: [],
          meta: { page: 1, per_page: 100, total: 0, last_page: 1 },
        }),
      ),
    );

    renderWithProviders(
      <Routes>
        <Route path="/genomics/uploads/:id" element={<UploadDetailPage />} />
      </Routes>,
      { initialRoute: "/genomics/uploads/42" },
    );

    expect(await screen.findByText(/review required:/i)).toBeInTheDocument();
    expect(screen.getByText(/unknown build/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /match persons/i })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /import to omop/i })).not.toBeInTheDocument();
  });

  it("displays preserved last_result.parse skipped and errors even when upload status is imported", async () => {
    const importedWithParseNotes = makeUpload({
      id: 43,
      filename: "imported-partial.json.gz",
      status: "imported",
      genome_build: "GRCh38",
      total_variants: 5,
      mapped_variants: 5,
      unmapped_variants: 0,
      review_required: 0,
      last_result: {
        operation: "import_to_omop",
        status: "succeeded",
        parse: {
          skipped: 2,
          duplicates: 1,
          errors: ["Row 3: missing reference allele", "Row 7: malformed chromosome"],
        },
      },
    });

    server.use(
      http.get("/api/genomics/uploads/43", () =>
        HttpResponse.json({ data: importedWithParseNotes }),
      ),
      http.get("/api/genomics/variants", () =>
        HttpResponse.json({
          data: [],
          meta: { page: 1, per_page: 100, total: 0, last_page: 1 },
        }),
      ),
    );

    const { unmount } = renderWithProviders(
      <Routes>
        <Route path="/genomics/uploads/:id" element={<UploadDetailPage />} />
      </Routes>,
      { initialRoute: "/genomics/uploads/43" },
    );

    const summary = await screen.findByTestId("upload-parse-summary");
    expect(summary).toHaveTextContent(/2 skipped rows/i);
    expect(summary).toHaveTextContent(/1 duplicate/i);
    expect(summary).toHaveTextContent(/2 parse errors/i);
    expect(summary).toHaveTextContent(/row 3: missing reference allele/i);
    unmount();

    server.use(
      http.get("/api/genomics/stats", () =>
        HttpResponse.json({
          data: {
            total_uploads: 1,
            total_variants: 5,
            mapped_variants: 5,
            review_required: 0,
            uploads_by_status: { imported: 1 },
            top_genes: {},
          },
        }),
      ),
      http.get("/api/genomics/uploads", () =>
        HttpResponse.json({
          data: [importedWithParseNotes],
          meta: { page: 1, per_page: 20, total: 1, last_page: 1 },
        }),
      ),
    );

    renderWithProviders(<GenomicsPage />, { initialRoute: "/genomics?tab=uploads" });
    expect(await screen.findByText(/2 skipped, 2 parse errors/i)).toBeInTheDocument();
  });

  it("supports keyboard tab navigation to ClinVar Reference and passes axe on both tabs", async () => {
    const user = userEvent.setup();

    server.use(
      http.get("/api/genomics/stats", () =>
        HttpResponse.json({
          data: {
            total_uploads: 1,
            total_variants: 4,
            mapped_variants: 1,
            review_required: 3,
            uploads_by_status: { review: 1 },
            top_genes: { BRCA1: 2 },
          },
        }),
      ),
      http.get("/api/genomics/uploads", () =>
        HttpResponse.json({
          data: [makeUpload()],
          meta: { page: 1, per_page: 20, total: 1, last_page: 1 },
        }),
      ),
      http.get("/api/genomics/clinvar/status", () =>
        HttpResponse.json({
          data: {
            total_variants: 1200,
            pathogenic_count: 300,
            last_sync: "2026-12-28T00:00:00Z",
            last_sync_papu: true,
          },
        }),
      ),
    );

    const { container } = renderWithProviders(<GenomicsPage />, { initialRoute: "/genomics?tab=uploads" });
    expect(await screen.findByText("report.fhir.json.gz")).toBeInTheDocument();
    expect((await axe(container)).violations).toEqual([]);

    // Keyboard ArrowRight switches to ClinVar Reference tab
    const uploadsTab = screen.getByRole("tab", { name: /uploads/i });
    uploadsTab.focus();
    await user.keyboard("{ArrowRight}");

    expect(screen.getByRole("tab", { name: /clinvar reference/i })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    expect(await screen.findByText("ClinVar Reference Database")).toBeInTheDocument();
    expect((await axe(container)).violations).toEqual([]);
  });

  it("polls uploads list only while pending/parsing and stops once settled", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      let fetchCount = 0;

      server.use(
        http.get("/api/genomics/stats", () =>
          HttpResponse.json({
            data: {
              total_uploads: 1,
              total_variants: fetchCount > 1 ? 4 : 0,
              mapped_variants: fetchCount > 1 ? 1 : 0,
              review_required: fetchCount > 1 ? 3 : 0,
              uploads_by_status: fetchCount > 1 ? { review: 1 } : { parsing: 1 },
              top_genes: {},
            },
          }),
        ),
        http.get("/api/genomics/uploads", () => {
          fetchCount += 1;
          return HttpResponse.json({
            data: [
              makeUpload({
                id: 50,
                filename: "live-parse.json.gz",
                status: fetchCount === 1 ? "parsing" : "review",
              }),
            ],
            meta: { page: 1, per_page: 20, total: 1, last_page: 1 },
          });
        }),
      );

      renderWithProviders(<GenomicsPage />, { initialRoute: "/genomics?tab=uploads" });

      expect(await screen.findByText("Parsing")).toBeInTheDocument();
      expect(fetchCount).toBe(1);

      // Advance past 3s active poll interval -> status transitions to review
      await act(async () => {
        await vi.advanceTimersByTimeAsync(3100);
      });
      expect(await screen.findByText("Review")).toBeInTheDocument();
      const settledCount = fetchCount;

      // Advance another 10s -> zero idle fetches once settled
      await act(async () => {
        await vi.advanceTimersByTimeAsync(10_000);
      });
      expect(fetchCount).toBe(settledCount);
    } finally {
      vi.useRealTimers();
    }
  });
});
