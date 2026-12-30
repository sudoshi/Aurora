import { Button } from "@/components/ui/Button";

interface PagerProps {
  page: number;
  lastPage: number;
  total: number;
  noun: string;
  onChange: (page: number) => void;
}

export function Pager({ page, lastPage, total, noun, onChange }: PagerProps) {
  if (lastPage <= 1) return null;
  return (
    <nav className="pagination admin-pager" aria-label={`Pages of ${noun}`}>
      <span>{total.toLocaleString("en-US")} {noun}, page {page} of {lastPage}</span>
      <span className="toolbar">
        <Button size="sm" disabled={page <= 1} onClick={() => onChange(page - 1)}>Previous</Button>
        <Button size="sm" disabled={page >= lastPage} onClick={() => onChange(page + 1)}>Next</Button>
      </span>
    </nav>
  );
}
