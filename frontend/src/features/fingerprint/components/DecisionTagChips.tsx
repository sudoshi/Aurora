import { useState } from "react";
import { tagLabel } from "../lib/similarity";

interface DecisionTagChipsProps { tags: string[]; selected: string[]; onChange: (tags: string[]) => void }

export function DecisionTagChips({ tags, selected, onChange }: DecisionTagChipsProps) {
  const [custom, setCustom] = useState("");
  const all = [...new Set([...tags, ...selected])];
  const add = () => {
    const tag = custom.trim().replace(/\s+/g, "-").slice(0, 100);
    if (tag && !selected.includes(tag)) onChange([...selected, tag]);
    setCustom("");
  };
  return (
    <>
      <div className="toolbar" role="group" aria-label="Decisions" style={{ marginBottom: 8 }}>
        {all.map((tag) => <button key={tag} type="button" className="filter-chip" aria-pressed={selected.includes(tag)} onClick={() => onChange(selected.includes(tag) ? selected.filter((t) => t !== tag) : [...selected, tag])}>{tagLabel(tag)}</button>)}
      </div>
      <div className="toolbar">
        <input className="form-input" aria-label="Another decision" placeholder="Another decision" value={custom} onChange={(e) => setCustom(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); add(); } }} />
        <button type="button" className="btn btn-secondary btn-sm" disabled={!custom.trim()} onClick={add}>Add</button>
      </div>
    </>
  );
}
