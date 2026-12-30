import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { createMockUser } from "@/test/factories";
import { server } from "@/test/mocks/server";
import { renderWithProviders, resetStores } from "@/test/utils";
import { useAuthStore } from "@/stores/authStore";
import { DocumentsTab } from "../../pages/caseDetail/DocumentsTab";

afterEach(() => { resetStores(); server.resetHandlers(); vi.restoreAllMocks(); });

const record = {
  id: 5, created_by: 3, title: "Pathology review", patient_id: 8,
  patient: { id: 8, first_name: "River", last_name: "Bell", mrn: "SYN-73" },
};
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
    renderWithProviders(<DocumentsTab record={record} />);

    expect(await screen.findByRole("button", { name: "Delete report-1.pdf" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Delete report-2.pdf" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Download report-2.pdf" }));
    await waitFor(() => expect(click).toHaveBeenCalled());
    expect(downloaded).toBe(1);
    fireEvent.click(screen.getByRole("button", { name: "Delete report-1.pdf" }));
    expect(screen.getByRole("button", { name: "Delete document" })).toHaveAccessibleDescription(/River Bell.*MRN SYN-73.*Case 5.*Pathology review.*report-1.pdf/);
    fireEvent.click(screen.getByRole("button", { name: "Keep it" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("keeps the patient and selected file with Upload and blocks oversize files on form submission", async () => {
    let uploads = 0;
    server.use(
      http.get("/api/cases/5/documents", () => HttpResponse.json({ success: true, data: [] })),
      http.post("/api/cases/5/documents", () => { uploads++; return HttpResponse.json({ success: true, data: row(3, 7) }); }),
    );
    renderWithProviders(<DocumentsTab record={record} />);
    await screen.findByText(/No document is attached/);
    fireEvent.click(screen.getByRole("button", { name: "Upload document" }));
    const dialog = screen.getByRole("dialog");
    const file = within(dialog).getByLabelText("File");
    const submit = within(dialog).getByRole("button", { name: "Upload" });
    expect(submit).toBeDisabled();
    const oversized = new File(["test"], "oversized.pdf");
    Object.defineProperty(oversized, "size", { value: 50 * 1024 * 1024 + 1 });
    fireEvent.change(file, { target: { files: [oversized] } });
    expect(file).toHaveAccessibleDescription(/larger than 50 MB/);
    expect(submit).toBeDisabled();
    fireEvent.submit(file.closest("form")!);
    fireEvent.change(file, { target: { files: [new File(["test"], "correct.pdf")] } });
    expect(submit).toBeEnabled();
    expect(submit).toHaveAccessibleDescription(/River Bell.*MRN SYN-73.*Case 5.*Pathology review.*correct.pdf/);
    fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(uploads).toBe(0);
  });

  it("withholds a document list returned for another case", async () => {
    server.use(http.get("/api/cases/5/documents", () =>
      HttpResponse.json({ success: true, data: [row(1, 7), { ...row(2, 8), case_id: 8 }] })));
    renderWithProviders(<DocumentsTab record={record} />);
    expect(await screen.findByText(/documents do not match this case/)).toBeInTheDocument();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
    expect(screen.queryByText(/report-\d.pdf/)).not.toBeInTheDocument();
  });
});
