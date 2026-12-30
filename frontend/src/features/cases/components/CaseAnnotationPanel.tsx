import { useState, type FormEvent } from "react";
import { QueryErrorState } from "@/components/ui/QueryErrorState";
import { apiErrorMessage } from "@/lib/api-error";
import { formatDateTime, humanize } from "@/lib/dates";
import { useCaseAnnotations, useCreateAnnotation } from "../hooks/useCases";

const DOMAINS = ["general", "condition", "medication", "procedure", "measurement", "observation", "imaging", "genomic"];

function AnnotationForm({ caseId }: { caseId: number }) {
  const [domain, setDomain] = useState("general");
  const [content, setContent] = useState("");
  const [reference, setReference] = useState("");
  const create = useCreateAnnotation();
  const submit = (event: FormEvent) => {
    event.preventDefault();
    create.mutate(
      { caseId, data: { domain, content: content.trim(), ...(reference.trim() ? { record_ref: reference.trim() } : {}) } },
      { onSuccess: () => { setContent(""); setReference(""); } },
    );
  };
  return (
    <form className="panel" onSubmit={submit} aria-labelledby="annotate-title">
      <h2 className="section-title" id="annotate-title" style={{ marginBottom: 12 }}>Add annotation</h2>
      <div className="form-group">
        <label className="form-label" htmlFor="annotation-domain">Part of the record</label>
        <select id="annotation-domain" className="form-input form-select" value={domain} onChange={(e) => setDomain(e.target.value)}>
          {DOMAINS.map((d) => <option key={d} value={d}>{humanize(d)}</option>)}
        </select>
      </div>
      <div className="form-group">
        <label className="form-label" htmlFor="annotation-ref">Record reference (optional)</label>
        <input id="annotation-ref" className="form-input" maxLength={255} value={reference} onChange={(e) => setReference(e.target.value)} />
        <p className="form-helper">For example, a study date or accession number.</p>
      </div>
      <div className="form-group">
        <label className="form-label" htmlFor="annotation-content">Annotation</label>
        <textarea id="annotation-content" className="form-input form-textarea" required value={content} onChange={(e) => setContent(e.target.value)} />
      </div>
      {create.isError && <p className="form-error" role="alert">{apiErrorMessage(create.error, "Unable to add the annotation. Please try again.")}</p>}
      <button type="submit" className="btn btn-primary" disabled={!content.trim() || create.isPending}>Add annotation</button>
    </form>
  );
}

export function CaseAnnotationPanel({ caseId }: { caseId: number }) {
  const annotations = useCaseAnnotations(caseId);
  const [domain, setDomain] = useState("");
  const all = annotations.data ?? [];
  const domains = [...new Set(all.map((a) => a.domain))];
  const shown = all.filter((a) => !domain || a.domain === domain);
  return (
    <div className="split">
      <section aria-labelledby="annotations-title">
        <div className="section-head"><h2 className="section-title" id="annotations-title">Annotations</h2><span className="section-note">Remarks on a specific part of the record</span></div>
        {domains.length > 1 && (
          <div className="toolbar" role="group" aria-label="Filter annotations" style={{ marginBottom: 14 }}>
            <button type="button" className="filter-chip" aria-pressed={!domain} onClick={() => setDomain("")}>All</button>
            {domains.map((d) => <button key={d} type="button" className="filter-chip" aria-pressed={domain === d} onClick={() => setDomain(d)}>{humanize(d)}</button>)}
          </div>
        )}
        {annotations.isLoading && <div className="skeleton" style={{ height: 90 }} />}
        {annotations.isError && <QueryErrorState message="Unable to load annotations. Please try again." onRetry={() => annotations.refetch()} isRetrying={annotations.isFetching} />}
        {annotations.data && all.length === 0 && <p className="section-note">Nothing is annotated yet.</p>}
        <ul className="case-thread">
          {shown.map((a) => (
            <li key={a.id}>
              <div className="case-message-head"><strong>{humanize(a.domain)}</strong>{a.record_ref && <span className="section-note">{a.record_ref}</span>}</div>
              <p className="case-message-body">{a.content}</p>
              <span className="section-note">{a.user?.name ?? "Former member"}, {formatDateTime(a.created_at)}</span>
            </li>
          ))}
        </ul>
      </section>
      <AnnotationForm caseId={caseId} />
    </div>
  );
}
