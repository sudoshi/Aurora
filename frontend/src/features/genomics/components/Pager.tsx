import { ChevronLeft, ChevronRight } from "lucide-react";

interface PagerProps {
  page: number;
  lastPage: number;
  total: number;
  /** Plural noun for what is listed, such as "variants". */
  noun: string;
  onChange: (page: number) => void;
}

export function Pager({ page, lastPage, total, noun, onChange }: PagerProps) {
  if (lastPage <= 1) return null;
  return (
    <div className="pagination">
      <span><span>Page {page} of {lastPage}</span><span>, {total.toLocaleString()} {noun}</span></span>
      <div className="pager-buttons">
        <button type="button" className="btn btn-secondary btn-sm" aria-label={`Previous page of ${noun}`} disabled={page <= 1} onClick={() => onChange(page - 1)}>
          <ChevronLeft size={15} aria-hidden="true" /> Previous
        </button>
        <button type="button" className="btn btn-secondary btn-sm" aria-label={`Next page of ${noun}`} disabled={page >= lastPage} onClick={() => onChange(page + 1)}>
          Next <ChevronRight size={15} aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
