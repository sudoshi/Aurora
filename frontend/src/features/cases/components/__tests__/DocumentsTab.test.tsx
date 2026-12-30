import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { createMockUser } from "@/test/factories";
import { server } from "@/test/mocks/server";
import { renderWithProviders, resetStores } from "@/test/utils";
import { useAuthStore } from "@/stores/authStore";
import { DocumentsTab } from "../../pages/caseDetail/DocumentsTab";

afterEach(() => { resetStores(); server.resetHandlers(); vi.restoreAllMocks(); });

const row = (id: number, uploadedBy: number) => ({ id, case_id: 5, filename: `report-${id}.pdf`, filepath: "", mime_type: "application/pdf", size: 2048, document_type: "pathology_report", description: null, uploaded_by: uploadedBy, created_at: "2026-12-01T10:00:00Z" });

describe("DocumentsTab", () => {
  it("offers deletion only for the reader's own upload, and downloads through the API", async () => {
    let downloaded = 0;
    URL.createObjectURL = vi.fn(() => "blob:report");
    URL.revokeObjectURL = vi.fn();
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    server.use(
      http.get("/api/cases/5/documents", () => HttpResponse.json({ success: true, data: [row(1, 7), row(2, 8)] })),
      http.get("/api/documents/2/download", () => { downloaded += 1; return new HttpResponse("pdf", { headers: { "Content-Type": "application/pdf" } }); }),
    );
    useAuthStore.getState().setAuth("t", createMockUser({ id: 7, roles: ["clinician"] }));
    renderWithProviders(<DocumentsTab caseId={5} createdBy={3} />);

    expect(await screen.findByRole("button", { name: "Delete report-1.pdf" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Delete report-2.pdf" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Download report-2.pdf" }));
    await waitFor(() => expect(click).toHaveBeenCalled());
    expect(downloaded).toBe(1);
  });
});
