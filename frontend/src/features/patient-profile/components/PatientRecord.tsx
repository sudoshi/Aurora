import { useCallback, useEffect, useMemo, useState } from "react";
import { PanelRightClose, PanelRightOpen } from "lucide-react";
import { QueryErrorState } from "@/components/ui/QueryErrorState";
import { useFingerprintPermissions } from "@/features/fingerprint/hooks/useFingerprint";
import { SimilarPatientsTab } from "@/features/fingerprint/components/SimilarPatientsTab";
import { useRoster } from "@/features/workspace/api";
import { downloadPatientEventsCsvFromServer, PROFILE_EVENT_PAGE_LIMIT, PROFILE_VIEW_SECTIONS } from "../api/profileApi";
import { ALL_EVENT_DOMAINS, DOMAIN_LABELS, usePatientEventPages } from "../hooks/usePatientEventPages";
import { usePatientProfile, usePatientStats } from "../hooks/useProfiles";
import { useRecordView, type RecordView } from "../hooks/useRecordView";
import type { ClinicalDomain } from "../types/profile";
import { downloadEventsAsCsv } from "../utils/csvExport";
import { CollaborationPanel } from "./CollaborationPanel";
import { PartialEventsNotice } from "./PartialEventsNotice";
import PatientGenomicsTab from "./PatientGenomicsTab";
import PatientImagingTab from "./PatientImagingTab";
import { PatientLabPanel } from "./PatientLabPanel";
import { PatientNotesTab } from "./PatientNotesTab";
import { PatientTimeline } from "./PatientTimeline";
import { PatientVisitView } from "./PatientVisitView";
import { PatientOdysseys } from "./record/PatientOdysseys";
import { RecordList } from "./record/RecordList";
import { RecordPanelContext, type PanelTab, type RecordPanel } from "./record/RecordPanelContext";
import { RecordSummary } from "./record/RecordSummary";

const VIEW_LABELS: Record<RecordView, string> = {
  summary: "Summary", timeline: "Timeline", list: "All records", labs: "Labs and vitals", visits: "Visits", notes: "Notes",
  imaging: "Imaging", genomics: "Genomics", diagnosis: "Diagnostic odyssey", similar: "Similar patients",
};

/** Views built from paged events, with the record types each one depends on. */
const VIEW_DOMAINS: Partial<Record<RecordView, readonly ClinicalDomain[]>> = {
  summary: ["condition", "medication"], timeline: ALL_EVENT_DOMAINS, labs: ["measurement"], visits: ALL_EVENT_DOMAINS,
};

interface PatientRecordProps {
  patientId: number;
  /** The case that comments go to; defaults to the patient's own case. */
  caseId?: number;
  /** Names the URL parameter that holds the open view. */
  viewParam?: string;
}

/** On a narrow screen the open view's tab may lie outside the scrolled strip. */
function showActiveTab(bar: HTMLElement | null) {
  const tab = bar?.querySelector<HTMLElement>('[aria-current="page"]');
  if (bar && tab) bar.scrollLeft = tab.offsetLeft - bar.offsetLeft - (bar.clientWidth - tab.offsetWidth) / 2;
}

/** Everything recorded about one patient, with the team's flags, tasks and comments beside it. */
export function PatientRecord({ patientId, caseId, viewParam = "view" }: PatientRecordProps) {
  const { view, domain, openView } = useRecordView(viewParam);
  const [panel, setPanel] = useState<{ tab: PanelTab; refs: string[] } | null>(null);
  // A new callback for each view, so React runs it again when the view changes.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const tabBar = useCallback((bar: HTMLElement | null) => showActiveTab(bar), [view]);
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);
  const { canView: canCompare } = useFingerprintPermissions();
  const { data: roster } = useRoster();
  const { data: stats } = usePatientStats(patientId);
  const { data: profile, isLoading, error, refetch, isFetching } = usePatientProfile(patientId, PROFILE_VIEW_SECTIONS, { eventLimit: PROFILE_EVENT_PAGE_LIMIT });
  const { mergedProfile, allEvents, domainStatus, hasAnyPartial, supportsServerPagedEvents, loadOlderForDomain, loadOlderForDomains } = usePatientEventPages(patientId, profile);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!((event.metaKey || event.ctrlKey) && event.shiftKey && event.key.toLowerCase() === "c")) return;
      event.preventDefault();
      setPanel((open) => (open ? null : { tab: "discuss", refs: [] }));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const recordPanel = useMemo<RecordPanel>(() => ({ openPanel: (tab, refs = []) => setPanel({ tab, refs }) }), []);
  const names = useMemo(() => new Map(allEvents.map((e) => [`${e.domain}:${e.id}`, e.concept_name])), [allEvents]);
  const refLabel = useCallback((ref: string) => {
    const [kind, id] = ref.split(":");
    return names.get(ref) ?? ({ general: `note ${id}`, genomic: `variant ${id}`, imaging: `imaging study ${id}` }[kind] ?? ref);
  }, [names]);

  if (isLoading) return <div className="stack" role="status" aria-label="Loading the record"><div className="skeleton skeleton-heading" /><div className="skeleton skeleton-card" /><div className="skeleton skeleton-card" /></div>;
  if (error || !profile || !mergedProfile) return <QueryErrorState message="This patient record could not be loaded. Check that the patient exists, or try again." onRetry={() => void refetch()} isRetrying={isFetching} />;

  const patient = roster?.find((p) => p.id === patientId);
  const counts: Partial<Record<RecordView, number>> = stats ? {
    labs: stats.measurements, visits: stats.visits, notes: stats.notes, imaging: Math.max(stats.imaging_studies, profile.imaging?.length ?? 0), genomics: stats.genomic_variants,
  } : {};
  const views = (Object.keys(VIEW_LABELS) as RecordView[]).filter((v) => v !== "similar" || canCompare);
  const active = views.includes(view) ? view : "summary";
  const needed = active === "list" ? (domain === "all" ? ALL_EVENT_DOMAINS : [domain]) : VIEW_DOMAINS[active];

  const exportCsv = async () => {
    const filename = `patient-${patientId}-${domain}.csv`;
    const local = () => downloadEventsAsCsv(domain === "all" ? allEvents : allEvents.filter((e) => e.domain === domain), filename);
    const partial = domain === "all" ? hasAnyPartial : domainStatus[domain].isPartial;
    setExportError(null);
    if (!supportsServerPagedEvents && !partial) return local();
    setExporting(true);
    try {
      await downloadPatientEventsCsvFromServer(patientId, domain, filename);
    } catch (err) {
      const status = (err as { response?: { status?: number } })?.response?.status;
      // A partial record is never exported from the browser: the file would look complete.
      if (!partial && (status === 404 || status === 501)) local();
      else setExportError("The complete CSV could not be exported. Try again.");
    } finally {
      setExporting(false);
    }
  };

  return (
    <RecordPanelContext.Provider value={recordPanel}>
      <div className="record-bar">
        <nav className="tab-bar" aria-label="Record views" ref={tabBar}>
          {views.map((v) => (
            <button key={v} type="button" className={`tab-item ${active === v ? "active" : ""}`} aria-current={active === v ? "page" : undefined} onClick={() => openView(v)}>
              {VIEW_LABELS[v]}{counts[v] != null && <span className="tab-count">{counts[v]?.toLocaleString()}</span>}
            </button>
          ))}
        </nav>
        <button type="button" className="btn btn-secondary btn-sm" aria-expanded={panel !== null} aria-label="Team activity" title="Team activity (Ctrl+Shift+C)" onClick={() => setPanel(panel ? null : { tab: "discuss", refs: [] })}>
          {panel ? <PanelRightClose size={15} aria-hidden="true" /> : <PanelRightOpen size={15} aria-hidden="true" />}<span className="record-bar-label">Team activity</span>
        </button>
      </div>
      <div className={panel ? "record-layout is-open" : "record-layout"}>
        <div className="stack">
          {exportError && <div role="alert" className="notice notice-critical">{exportError}</div>}
          {needed && <PartialEventsNotice contextLabel={active === "list" && domain !== "all" ? DOMAIN_LABELS[domain].plural : VIEW_LABELS[active]} domains={needed} domainStatus={domainStatus} onLoadDomain={(d) => void loadOlderForDomain(d)} onLoadDomains={(ds) => void loadOlderForDomains(ds)} />}
          {active === "summary" && <RecordSummary patientId={patientId} profile={mergedProfile} roster={patient} onOpen={openView} />}
          {active === "timeline" && <PatientTimeline events={allEvents} />}
          {active === "list" && <RecordList patientId={patientId} events={allEvents} domain={domain} onDomain={(d) => openView("list", d)} domainStatus={domainStatus} onExport={() => void exportCsv()} isExporting={exporting} />}
          {active === "labs" && <PatientLabPanel events={allEvents} patientId={patientId} />}
          {active === "visits" && <PatientVisitView events={allEvents} patientId={patientId} />}
          {active === "notes" && <PatientNotesTab patientId={patientId} />}
          {active === "imaging" && <PatientImagingTab studies={profile.imaging ?? []} patientId={patientId} />}
          {active === "genomics" && <PatientGenomicsTab patientId={patientId} />}
          {active === "diagnosis" && <PatientOdysseys patient={profile.patient} />}
          {active === "similar" && <SimilarPatientsTab patientId={patientId} />}
        </div>
        {panel && <CollaborationPanel patientId={patientId} caseId={caseId ?? patient?.case?.id ?? null} tab={panel.tab} onTab={(tab) => setPanel({ ...panel, tab })} refs={panel.refs} onClearRefs={() => setPanel((p) => p && { ...p, refs: [] })} refLabel={refLabel} onOpen={openView} onClose={() => setPanel(null)} />}
      </div>
    </RecordPanelContext.Provider>
  );
}
