import { useWorkspaceNavigation } from "@/config/useWorkspaceNavigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link, NavLink, useLocation, useParams } from "react-router-dom";
import ReactMarkdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";
import { ArrowRight, Search } from "lucide-react";
import { CapabilityStatusBadge } from "../components/CapabilityStatusBadge";
import { handbookBody, handbookPages, handbookSections, type HandbookPage as Page } from "../content";
import { pageHeadings, slugify } from "../headings";

function textOf(node: ReactNode): string {
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(textOf).join("");
  return typeof node === "object" && node !== null && "props" in node ? textOf((node.props as { children?: ReactNode }).children) : "";
}

const MARKDOWN: Components = {
  h2: ({ children }) => <h2 id={slugify(textOf(children))}>{children}</h2>,
  a: ({ href = "", children }) => (href.startsWith("/") || href.startsWith("#") ? <Link to={href}>{children}</Link> : <a href={href} target="_blank" rel="noopener noreferrer">{children}</a>),
  pre: ({ children }) => <pre tabIndex={0}>{children}</pre>,
  table: ({ children }) => <table tabIndex={0}>{children}</table>,
};

function Contents({ activeId }: { activeId?: string }) {
  const contents = useRef<HTMLElement>(null);
  useEffect(() => {
    const nav = contents.current;
    const active = nav?.querySelector<HTMLElement>('[aria-current="page"]');
    if (!nav || !active) return;
    const item = active.getBoundingClientRect();
    const bounds = nav.getBoundingClientRect();
    if (item.top < bounds.top + 52 || item.bottom > bounds.bottom) {
      nav.scrollTop += item.top - bounds.top - bounds.height / 2;
    }
  }, [activeId]);
  const [query, setQuery] = useState("");
  const q = query.trim().toLowerCase();
  const match = (p: Page) => !q || `${p.title} ${p.summary}`.toLowerCase().includes(q) || (handbookBody(p.id) ?? "").toLowerCase().includes(q);
  const sections = handbookSections.map((s) => ({ ...s, pages: s.pages.filter(match) })).filter((s) => s.pages.length > 0);
  return (
    <nav ref={contents} className="handbook-nav neo-surface" aria-label="Handbook contents">
      <label className="search-bar"><Search size={15} aria-hidden="true" /><input type="search" aria-label="Search the handbook" placeholder="Search the full text" value={query} onChange={(e) => setQuery(e.target.value)} /></label>
      {sections.length === 0 && <p role="status" className="row-meta">No page contains this text.</p>}
      {sections.map(({ section, pages }) => (
        <details key={section} open={q !== "" || !activeId || pages.some((p) => p.id === activeId)}>
          <summary>{section}<span className="tab-count">{pages.length}</span></summary>
          <ul>{pages.map((p) => <li key={p.id}><NavLink to={`/handbook/${p.id}`}>{p.title}</NavLink></li>)}</ul>
        </details>
      ))}
    </nav>
  );
}

function Index() {
  return (
    <article className="handbook-page neo-surface">
      <header><h1 className="page-title">Handbook</h1><p className="page-subtitle">What each part of Aurora does, how it computes its results, and where it stops. Every page cites the code it describes.</p></header>
      {handbookSections.map(({ section, pages }) => (
        <section key={section} className="capability-section"><h2 className="section-title">{section}</h2>
          <ul className="rows">{pages.map((p) => <li key={p.id}><Link className="row" to={`/handbook/${p.id}`}><span className="row-main"><span className="row-title"><strong>{p.title}</strong></span><span className="row-meta">{p.summary}</span></span>{p.status !== "available" && <CapabilityStatusBadge status={p.status} />}</Link></li>)}</ul></section>
      ))}
    </article>
  );
}

function Article({ page, body }: { page: Page; body: string }) {
  const { canOpen } = useWorkspaceNavigation();
  const { hash } = useLocation();
  const top = useRef<HTMLElement>(null);
  const headings = pageHeadings(body);
  const position = handbookPages.indexOf(page);
  const previous = handbookPages[position - 1];
  const next = handbookPages[position + 1];

  useEffect(() => {
    const target = hash ? document.getElementById(hash.slice(1)) : top.current;
    const main = top.current?.closest("main");
    if (main && target) {
      main.scrollTop += target.getBoundingClientRect().top - main.getBoundingClientRect().top - 10;
    }
  }, [hash, page.id]);

  return (
    <article className="handbook-page neo-surface" ref={top}>
      <header>
        <p className="row-meta">{page.section}</p>
        <h1 className="page-title">{page.title}</h1>
        <p className="page-subtitle">{page.summary}</p>
        <div className="toolbar"><CapabilityStatusBadge status={page.status} />{page.route && canOpen(page.route) && <Link className="btn btn-secondary btn-sm" to={page.route}>Open this part of Aurora<ArrowRight size={14} aria-hidden="true" /></Link>}</div>
        {headings.length > 2 && <ul className="handbook-toc neo-well" aria-label="On this page">{headings.map((h) => <li key={h.id}><Link to={`#${h.id}`}>{h.text}</Link></li>)}</ul>}
      </header>
      <div className="prose"><ReactMarkdown remarkPlugins={[remarkGfm]} components={MARKDOWN}>{body}</ReactMarkdown></div>
      <footer className="handbook-footer">{previous ? <Link to={`/handbook/${previous.id}`}><span className="row-meta">Previous</span>{previous.title}</Link> : <span />}{next && <Link to={`/handbook/${next.id}`}><span className="row-meta">Next</span>{next.title}</Link>}</footer>
    </article>
  );
}

export function HandbookPage() {
  const { id } = useParams<{ id: string }>();
  const page = handbookPages.find((p) => p.id === id);
  const body = page ? handbookBody(page.id) : null;
  return (
    <div className="handbook page">
      <Contents key={page?.section} activeId={page?.id} />
      {page && body !== null ? <Article key={page.id} page={page} body={body} /> : id ? (
        <div className="empty-state"><h1 className="empty-title">There is no handbook page at this address</h1><p className="empty-message">It may have been renamed.</p><Link className="link" to="/handbook">Go to the handbook contents</Link></div>
      ) : <Index />}
    </div>
  );
}
