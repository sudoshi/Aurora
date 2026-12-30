import { Download, Flag, MessageSquare, X } from "lucide-react";

interface SelectActToolbarProps {
  selectedCount: number;
  noun: string;
  onClear: () => void;
  onDiscuss?: () => void;
  onFlag: () => void;
  onExport: () => void;
}

/** Actions for the rows selected in a list. */
export function SelectActToolbar({ selectedCount, noun, onClear, onDiscuss, onFlag, onExport }: SelectActToolbarProps) {
  if (selectedCount === 0) return null;
  return (
    <div className="select-bar" role="toolbar" aria-label="Selection">
      <strong>{selectedCount} {noun}{selectedCount === 1 ? "" : "s"} selected</strong>
      {onDiscuss && <button type="button" className="btn btn-secondary btn-sm" onClick={onDiscuss}><MessageSquare size={14} aria-hidden="true" />Discuss</button>}
      <button type="button" className="btn btn-secondary btn-sm" onClick={onFlag}><Flag size={14} aria-hidden="true" />Flag</button>
      <button type="button" className="btn btn-secondary btn-sm" onClick={onExport}><Download size={14} aria-hidden="true" />Export CSV</button>
      <button type="button" className="btn btn-ghost btn-sm" onClick={onClear}><X size={14} aria-hidden="true" />Clear</button>
    </div>
  );
}
