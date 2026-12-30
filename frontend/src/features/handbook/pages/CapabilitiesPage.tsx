import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, Search } from "lucide-react";
import { useAuthStore } from "@/stores/authStore";
import { CapabilityStatusBadge } from "../components/CapabilityStatusBadge";
import { STATUS_TEXT } from "../status";
import { handbookPages, type CapabilityStatus, type HandbookPage } from "../content";

const STATUSES: CapabilityStatus[] = ["available", "limited", "disconnected"];

function Capability({ page, canOpen }: { page: HandbookPage; canOpen: boolean }) {
  return (
    <li className="capability">
      <div className="capability-head"><h3>{page.title}</h3>{page.status !== "available" && <CapabilityStatusBadge status={page.status} />}</div>
      <p>{page.summary}</p>
      <div className="capability-links">
        {page.route && canOpen && <Link className="btn btn-secondary btn-sm" to={page.route} aria-label={`Open ${page.title}`}>Open<ArrowRight size={14} aria-hidden="true" /></Link>}
        <Link className="link" to={`/handbook/${page.id}`}>How it works<span className="sr-only">: {page.title}</span></Link>
      </div>
    </li>
  );
}

/** Every capability with a way into it and a way to its documentation. */
export function CapabilitiesPage() {
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState<CapabilityStatus | null>(null);
  const isAdmin = useAuthStore((s) => s.isAdmin);
  const capabilities = useMemo(() => handbookPages.filter((p) => p.section !== "Orientation"), []);
  const q = query.trim().toLowerCase();
  const shown = capabilities.filter((p) => (!status || p.status === status) && (!q || `${p.title} ${p.summary} ${p.section}`.toLowerCase().includes(q)));
  const sections = [...new Set(shown.map((p) => p.section))];

  return (
    <div>
      <header className="page-header"><div><h1 className="page-title">Capabilities</h1>
        <p className="page-subtitle">Everything Aurora can do. Open a capability to use it, or read how it computes its results and where it stops.</p></div></header>
      <div className="toolbar">
        <label className="search-bar"><Search size={15} aria-hidden="true" /><input type="search" aria-label="Search capabilities" placeholder="Search capabilities" value={query} onChange={(e) => setQuery(e.target.value)} /></label>
        <div className="segmented" role="group" aria-label="Status">
          <button type="button" aria-pressed={status === null} onClick={() => setStatus(null)}>All {capabilities.length}</button>
          {STATUSES.map((s) => <button key={s} type="button" aria-pressed={status === s} title={STATUS_TEXT[s].meaning} onClick={() => setStatus(s)}>{STATUS_TEXT[s].label} {capabilities.filter((p) => p.status === s).length}</button>)}
        </div>
        <span className="toolbar-end">{status ? STATUS_TEXT[status].meaning : ""}</span>
      </div>
      {shown.length === 0 && <p className="empty-state">No capability matches.</p>}
      {sections.map((section) => (
        <section key={section} className="capability-section" aria-label={section}>
          <h2 className="section-title">{section}</h2>
          <ul className="capability-list">{shown.filter((p) => p.section === section).map((p) => <Capability key={p.id} page={p} canOpen={!p.route?.startsWith("/admin") || isAdmin()} />)}</ul>
        </section>
      ))}
    </div>
  );
}
