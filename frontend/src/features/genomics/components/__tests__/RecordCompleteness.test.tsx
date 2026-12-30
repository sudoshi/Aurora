import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import type { GenomicUpload, PaginatedResponse } from "../../types";
import { Call } from "../Call";
import { GenomicUploadsTable } from "../GenomicUploadsTable";

function uploads(parse: { skipped?: number; duplicates?: number; errors?: string[] } | null) {
  const upload = {
    id: 1, filename: "panel.vcf", file_format: "vcf", file_size_bytes: 2048, genome_build: null, total_variants: 12,
    status: "imported", created_at: "2026-01-10T10:00:00Z", last_result: { parse },
  } as unknown as GenomicUpload;
  const page = { data: [upload], current_page: 1, last_page: 1, per_page: 20, total: 1 } as PaginatedResponse<GenomicUpload>;
  render(
    <MemoryRouter>
      <GenomicUploadsTable uploadsPage={page} isLoading={false} onPageChange={vi.fn()} isAdminUser annotatingId={null}
        onAnnotate={vi.fn()} onRequestDelete={vi.fn()} onUpload={vi.fn()} />
    </MemoryRouter>,
  );
}

describe("record completeness", () => {
  it("lists skipped rows, parse errors and duplicates beside the variant count", () => {
    uploads({ skipped: 2, errors: ["line 4"], duplicates: 3 });
    expect(screen.getByText("2 skipped, 1 parse error, 3 duplicates")).toBeInTheDocument();
    expect(screen.getByText("Unknown")).toBeInTheDocument();
  });

  it("adds no note when the file was read whole", () => {
    uploads({ skipped: 0, errors: [], duplicates: 0 });
    expect(screen.queryByText(/skipped|duplicate|parse error/)).not.toBeInTheDocument();
  });

  it("marks a missing call differently from a recorded one", () => {
    render(<><Call value={null} /><Call value="benign" /></>);
    expect(screen.getByText("Unclassified")).toHaveClass("call-none");
    expect(screen.getByText("Benign")).not.toHaveClass("call-none");
  });
});
