import { useRef, useState, type FormEvent } from "react";
import { createPortal } from "react-dom";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import { useModalFocus } from "@/hooks/useModalFocus";
import { useAbbyStore } from "@/stores/abbyStore";
import { PatientIdentity } from "@/components/ui/PatientIdentity";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { Plus, X } from "lucide-react";
import { QueryErrorState } from "@/components/ui/QueryErrorState";
import apiClient from "@/lib/api-client";
import { apiErrorMessage } from "@/lib/api-error";
import { formatDateTime } from "@/lib/dates";
import { usePatientCollaboration } from "../hooks/useCollaboration";
import { viewForRef, type OpenView } from "../hooks/useRecordView";
import type { AnchoredDiscussion } from "../types/collaboration";
import { DecisionList, FlagList, WorkList } from "./record/OpenItems";
import { TaskDialog } from "./record/RecordDialogs";
import { useRecordPanel, type PanelTab } from "./record/RecordPanelContext";

const TABS: { id: PanelTab; label: string }[] = [
  { id: "discuss", label: "Discussion" }, { id: "tasks", label: "Tasks" }, { id: "flags", label: "Flags" }, { id: "decisions", label: "Decisions" },
];

interface CollaborationPanelProps {
  patientId: number;
  caseId: number | null;
  tab: PanelTab;
  onTab: (tab: PanelTab) => void;
  /** Records the next comment is about. */
  refs: string[];
  onClearRefs: () => void;
  refLabel: (ref: string) => string;
  onOpen: OpenView;
  onClose: () => void;
}

function Discussion({ threads, onOpen, refLabel }: { threads: AnchoredDiscussion[]; onOpen: OpenView; refLabel: (ref: string) => string }) {
  if (threads.length === 0) return <p className="panel-empty">No comments on this record yet.</p>;
  return (
    <ul className="rows">
      {threads.map((d) => (
        <li key={d.id} className="row row-top"><span className="row-main">
          <span className="row-meta">{d.user?.name ?? "Unknown"}, {formatDateTime(d.created_at)}</span>
          {d.record_ref && <button type="button" className="ref-chip" onClick={() => onOpen(...viewForRef(d.record_ref ?? ""))}>{refLabel(d.record_ref)}</button>}
          <span className="row-text">{d.content}</span>
        </span></li>
      ))}
    </ul>
  );
}

type ComposerProps = Pick<CollaborationPanelProps, "patientId" | "refs" | "onClearRefs" | "refLabel"> & {
  caseId: number;
  draft: string;
  setDraft: (value: string) => void;
};

function Composer({ patientId, caseId, refs, onClearRefs, refLabel, draft, setDraft }: ComposerProps) {
  const queryClient = useQueryClient();
  const post = useMutation({
    mutationFn: async (content: string) => {
      const ref = refs.length === 1 ? refs[0] : undefined;
      const about = refs.length > 1 ? `About ${refs.map(refLabel).join(", ")}:\n` : "";
      await apiClient.post(`/cases/${caseId}/discussions`, { content: about + content, record_ref: ref, domain: ref?.split(":")[0] });
    },
    onSuccess: () => {
      setDraft("");
      onClearRefs();
      void queryClient.invalidateQueries({ queryKey: ["patient-collaboration", patientId] });
      void queryClient.invalidateQueries({ queryKey: ["cases", caseId, "discussions"] });
    },
  });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (draft.trim()) post.mutate(draft.trim());
  };
  return (
    <form className="record-composer" onSubmit={submit}>
      {refs.length > 0 && <p className="row-meta">About {refs.map(refLabel).join(", ")} <button type="button" className="link" onClick={onClearRefs}>Remove</button></p>}
      <textarea className="form-input form-textarea" aria-label="Comment" placeholder="Comment for the case team" rows={3} maxLength={4000} value={draft} onChange={(e) => setDraft(e.target.value)} />
      {post.isError && <p className="form-error" role="alert">{apiErrorMessage(post.error, "The comment was not posted. Try again.")}</p>}
      <div className="toolbar"><Link className="link row-meta" to={`/cases/${caseId}?tab=discussion`}>Open the case discussion</Link>
        <button type="submit" className="btn btn-primary btn-sm toolbar-end" disabled={!draft.trim() || post.isPending}>{post.isPending ? "Posting" : "Post"}</button></div>
    </form>
  );
}

/** Discussion, tasks, flags and decisions beside the record they are about. */
export function CollaborationPanel({ patientId, caseId, tab, onTab, refs, onClearRefs, refLabel, onOpen, onClose }: CollaborationPanelProps) {
  const { data, isLoading, isError, refetch, isFetching } = usePatientCollaboration(patientId);
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState("");
  const panel = useRef<HTMLElement>(null);
  const abbyOpen = useAbbyStore((s) => s.panelOpen);
  const overlay = useMediaQuery(abbyOpen ? "(max-width: 1660px)" : "(max-width: 1279px)");
  const patient = useRecordPanel()?.patient;
  useModalFocus(panel, overlay, onClose);
  const counts: Partial<Record<PanelTab, number>> = { tasks: (data?.tasks ?? []).length + (data?.follow_ups ?? []).length, flags: (data?.flags ?? []).length };

  const content = (
    <aside className="record-panel" aria-label="Team activity" ref={panel}
      role={overlay ? "dialog" : undefined} aria-modal={overlay || undefined} tabIndex={-1}>
      <div className="record-panel-head"><h2 className="section-title">Team activity</h2>
        <button type="button" className="btn btn-ghost btn-icon btn-sm" aria-label="Close team activity" onClick={onClose}><X size={16} aria-hidden="true" /></button></div>
      {overlay && patient?.id === patientId && <PatientIdentity patient={patient} variant="confirmation" />}
      <div className="tab-bar" role="group" aria-label="Team activity sections">
        {TABS.map((t) => <button key={t.id} type="button" className={`tab-item ${tab === t.id ? "active" : ""}`} aria-pressed={tab === t.id} onClick={() => onTab(t.id)}>{t.label}{counts[t.id] ? <span className="tab-count">{counts[t.id]}</span> : null}</button>)}
      </div>
      <div className="record-panel-body">
        {isLoading && <div className="skeleton skeleton-card" role="status" aria-label="Loading team activity" />}
        {isError && <QueryErrorState compact message="Team activity could not be loaded." onRetry={() => void refetch()} isRetrying={isFetching} />}
        {data && tab === "discuss" && <Discussion threads={(data.discussions ?? [])} onOpen={onOpen} refLabel={refLabel} />}
        {data && tab === "tasks" && <><WorkList patientId={patientId} tasks={data.tasks ?? []} followUps={data.follow_ups ?? []} />
          <div className="panel-empty"><button type="button" className="btn btn-secondary btn-sm" onClick={() => setAdding(true)}><Plus size={14} aria-hidden="true" />Create task</button></div></>}
        {data && tab === "flags" && <FlagList patientId={patientId} flags={data.flags ?? []} onOpen={onOpen} />}
        {data && tab === "decisions" && <DecisionList decisions={data.decisions ?? []} />}
      </div>
      {tab === "discuss" && (caseId
        ? <Composer patientId={patientId} caseId={caseId} refs={refs} onClearRefs={onClearRefs} refLabel={refLabel} draft={draft} setDraft={setDraft} />
        : <p className="record-composer row-meta">Comments belong to a case. <Link className="link" to={`/cases?new=1&patient=${patientId}`}>Open a case</Link> to start a discussion.</p>)}
      {adding && <TaskDialog patientId={patientId} onClose={() => setAdding(false)} />}
    </aside>
  );
  return overlay ? createPortal(
    <><div className="drawer-backdrop" onClick={onClose} />{content}</>,
    document.body,
  ) : content;
}
