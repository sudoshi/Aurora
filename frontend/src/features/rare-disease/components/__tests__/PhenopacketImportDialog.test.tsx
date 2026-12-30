import { describe, it, expect, afterEach, vi } from "vitest";
import { screen, waitFor, fireEvent, act } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { server } from "@/test/mocks/server";
import { renderWithProviders, resetStores } from "@/test/utils";
import { PhenopacketImportDialog } from "../PhenopacketImportDialog";

afterEach(() => resetStores());

describe("PhenopacketImportDialog", () => {
  it("rejects invalid JSON / schema before sending", async () => {
    renderWithProviders(<PhenopacketImportDialog odysseyId={7} destination="Orla Tevrin · MRN SYN-43" open onClose={vi.fn()} />);
    fireEvent.change(screen.getByLabelText(/phenopacket json/i), { target: { value: "{ not json" } });
    fireEvent.click(screen.getByRole("button", { name: /^import$/i }));
    expect(await screen.findByText(/invalid json|valid hpo|phenotypicfeatures/i)).toBeInTheDocument();
  });

  it("imports a valid phenopacket and reports the result", async () => {
    server.use(
      http.post("/api/odysseys/7/import-phenopacket", () =>
        HttpResponse.json({ success: true, data: { imported: 1, skipped: 0 } }),
      ),
    );
    const onClose = vi.fn();
    renderWithProviders(<PhenopacketImportDialog odysseyId={7} destination="Orla Tevrin · MRN SYN-43" open onClose={onClose} />);

    const valid = JSON.stringify({ phenotypicFeatures: [{ type: { id: "HP:0001250", label: "Seizure" } }] });
    fireEvent.change(screen.getByLabelText(/phenopacket json/i), { target: { value: valid } });
    fireEvent.click(screen.getByRole("button", { name: /^import$/i }));

    await waitFor(() => expect(screen.getByText(/imported 1/i)).toBeInTheDocument());
    const submit = screen.getByRole("button", { name: "Import" });
    expect(submit).toHaveAccessibleDescription(/MRN SYN-43.*Odyssey 7/);
    expect(submit).toBeDisabled();
  });

  it("clears the previous payload while loading and ignores late file results after a paste", async () => {
    renderWithProviders(<PhenopacketImportDialog odysseyId={7} destination="Orla Tevrin · MRN SYN-43" open onClose={vi.fn()} />);
    const source = screen.getByLabelText("Choose a file");
    const json = screen.getByLabelText("Phenopacket JSON");
    const submit = screen.getByRole("button", { name: "Import" });
    const pending = Promise.withResolvers<string>();
    fireEvent.change(json, { target: { value: "first" } });
    fireEvent.change(source, { target: { files: [{ text: () => pending.promise }] } });
    expect(submit).toBeDisabled();
    expect(json).toHaveValue("");
    fireEvent.change(json, { target: { value: "new draft" } });
    await act(async () => { pending.resolve("old text"); await pending.promise; });
    expect(json).toHaveValue("new draft");
    fireEvent.change(source, { target: { files: [{ text: () => Promise.reject(new Error("unreadable")) }] } });
    expect(await screen.findByRole("alert")).toHaveTextContent("Unable to read this file");
    expect(json).toHaveValue("");
    expect(submit).toBeDisabled();
  });
});
