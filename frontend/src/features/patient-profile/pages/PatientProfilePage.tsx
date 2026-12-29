import { useState, useMemo, useEffect } from "react";
import { useParams, useNavigate } from "react-router-dom";
import {
  ArrowLeft,
  Loader2,
  LayoutList,
  Activity,
  FlaskConical,
  Hospital,
  Download,
  FileText,
  Clock,
  User,
  X,
  Brain,
  Search,
  ChevronLeft,
  ChevronRight,
  ScanLine,
  Dna,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { usePatients, usePatientProfile, usePatientStats, usePatientSearch } from "../hooks/useProfiles";
import {
  PROFILE_VIEW_SECTIONS,
  PROFILE_EVENT_PAGE_LIMIT,
  downloadPatientEventsCsvFromServer,
} from "../api/profileApi";
import {
  ALL_EVENT_DOMAINS,
  usePatientEventPages,
} from "../hooks/usePatientEventPages";
import { PartialEventsNotice } from "../components/PartialEventsNotice";
import { PatientDemographicsCard } from "../components/PatientDemographicsCard";
import { PatientTimeline } from "../components/PatientTimeline";
import { ClinicalEventCard } from "../components/ClinicalEventCard";
import { PatientBriefing } from "../components/PatientBriefing";
import { PatientLabPanel } from "../components/PatientLabPanel";
import { PatientVisitView } from "../components/PatientVisitView";
import { PatientNotesTab } from "../components/PatientNotesTab";
import { SimilarPatientsTab } from "@/features/fingerprint/components/SimilarPatientsTab";
import { useFingerprintPermissions } from "@/features/fingerprint/hooks/useFingerprint";
import PatientImagingTab from "../components/PatientImagingTab";
import PatientGenomicsTab from "../components/PatientGenomicsTab";
import { useProfileStore } from "@/stores/profileStore";
import { CollaborationPanel } from '../components/CollaborationPanel';
import { VIEW_TAB_TO_DOMAIN } from '../types/collaboration';
import { downloadEventsAsCsv } from "../utils/csvExport";
import { QueryErrorState } from "@/components/ui/QueryErrorState";

type ViewMode = "briefing" | "timeline" | "list" | "labs" | "visits" | "notes" | "imaging" | "genomics" | "similar";

type DomainTab =
  | "all"
  | "condition"
  | "medication"
  | "procedure"
  | "measurement"
  | "observation"
  | "visit";

const DOMAIN_TABS: { key: DomainTab; label: string }[] = [
  { key: "all", label: "All" },
  { key: "condition", label: "Conditions" },
  { key: "medication", label: "Medications" },
  { key: "procedure", label: "Procedures" },
  { key: "measurement", label: "Measurements" },
  { key: "observation", label: "Observations" },
  { key: "visit", label: "Visits" },
];

const VIEW_BUTTONS: {
  mode: ViewMode;
  icon: React.ReactNode;
  label: string;
}[] = [
  { mode: "briefing", icon: <User size={12} />, label: "Briefing" },
  { mode: "timeline", icon: <Activity size={12} />, label: "Timeline" },
  { mode: "list", icon: <LayoutList size={12} />, label: "List" },
  { mode: "labs", icon: <FlaskConical size={12} />, label: "Labs" },
  { mode: "visits", icon: <Hospital size={12} />, label: "Visits" },
  { mode: "notes", icon: <FileText size={12} />, label: "Notes" },
  { mode: "imaging", icon: <ScanLine size={12} />, label: "Imaging" },
  { mode: "genomics", icon: <Dna size={12} />, label: "Genomics" },
  { mode: "similar", icon: <Brain size={12} />, label: "Similar Patients" },
];

export default function PatientProfilePage() {
  const { personId } = useParams<{ personId: string }>();
  const navigate = useNavigate();

  const parsedPersonId = personId ? Number(personId) : null;
  const [viewMode, setViewMode] = useState<ViewMode>("briefing");
  const [domainTab, setDomainTab] = useState<DomainTab>("all");
  const [panelOpen, setPanelOpen] = useState(false);
  const [panelTab, _setPanelTab] = useState<'discuss' | 'tasks' | 'flags' | 'decisions'>('discuss');
  const [panelRecordRef, _setPanelRecordRef] = useState<string | undefined>();
  const [isExportingCsv, setIsExportingCsv] = useState(false);
  const [csvExportError, setCsvExportError] = useState<string | null>(null);

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.shiftKey && e.key.toLowerCase() === 'c') {
        e.preventDefault();
        setPanelOpen(prev => !prev);
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, []);

  const { recentProfiles, addRecentProfile, clearRecentProfiles } = useProfileStore();
  const { canView: canViewFingerprint } = useFingerprintPermissions();

  const {
    data: profile,
    isLoading: loadingProfile,
    error: profileError,
    isFetching: fetchingProfile,
    refetch: refetchProfile,
  } = usePatientProfile(parsedPersonId, PROFILE_VIEW_SECTIONS, {
    eventLimit: PROFILE_EVENT_PAGE_LIMIT,
  });

  useEffect(() => {
    if (profile && parsedPersonId) {
      const fullName = [profile.patient.first_name, profile.patient.last_name]
        .filter(Boolean)
        .join(" ") || `Patient #${parsedPersonId}`;
      addRecentProfile({
        patientId: parsedPersonId,
        name: fullName,
        mrn: profile.patient.mrn ?? "",
      });
    }
  }, [profile, parsedPersonId, addRecentProfile]);

  const { data: profileStats, isError: statsError } = usePatientStats(parsedPersonId);
  const hasStats = profileStats != null && !statsError;

  const {
    mergedProfile,
    allEvents,
    domainStatus,
    totalLoadedCount,
    totalServerCount,
    hasAnyPartial,
    supportsServerPagedEvents,
    loadOlderForDomain,
    loadOlderForDomains,
  } = usePatientEventPages(parsedPersonId, profile, PROFILE_EVENT_PAGE_LIMIT);

  const filteredEvents = useMemo(() => {
    if (domainTab === "all") return allEvents;
    return allEvents.filter((e) => e.domain === domainTab);
  }, [allEvents, domainTab]);

  const handleExportCsv = async () => {
    if (!profile || !parsedPersonId || isExportingCsv) return;
    const filename = `patient-${parsedPersonId}-${domainTab}.csv`;
    const selectedPartial =
      domainTab === "all" ? hasAnyPartial : domainStatus[domainTab].isPartial;

    setCsvExportError(null);

    // Use authenticated server CSV export when paged events are active so partial views still export complete data
    if (supportsServerPagedEvents || selectedPartial) {
      setIsExportingCsv(true);
      try {
        await downloadPatientEventsCsvFromServer(parsedPersonId, domainTab, filename);
      } catch (err) {
        const status = (err as { response?: { status?: number } })?.response?.status;
        if (!selectedPartial && (status === 404 || status === 501)) {
          downloadEventsAsCsv(filteredEvents, filename);
        } else {
          setCsvExportError(
            "Unable to export complete CSV from the server. Please try again.",
          );
        }
      } finally {
        setIsExportingCsv(false);
      }
      return;
    }

    downloadEventsAsCsv(filteredEvents, filename);
  };

  // No personId: show patient list landing
  if (!parsedPersonId) {
    return <PatientListLanding navigate={navigate} recentProfiles={recentProfiles} clearRecentProfiles={clearRecentProfiles} />;
  }

  // Profile view
  return (
    <div className={`flex-1 transition-all duration-300 ${panelOpen ? 'mr-80' : ''}`}>
    <div className="space-y-5">
      {/* Header */}
      <div className="flex items-start justify-between gap-4">
        <div className="flex-1 min-w-0">
          <button
            type="button"
            onClick={() => navigate("/profiles")}
            className="inline-flex items-center gap-1 text-sm text-[#7A8298] hover:text-[#E8ECF4] transition-colors mb-3"
          >
            <ArrowLeft size={14} />
            Patient Profiles
          </button>
          <h1 className="text-2xl font-bold text-[#E8ECF4]">
            {profile?.patient
              ? `${profile.patient.first_name ?? ""} ${profile.patient.last_name ?? ""}`.trim() || "Patient Profile"
              : "Patient Profile"}
          </h1>
          <p className="mt-1 text-sm text-[var(--text-muted)]">
            Patient #{parsedPersonId}
            {profile?.patient?.mrn ? ` · MRN ${profile.patient.mrn}` : ""}
          </p>
        </div>
      </div>

      {/* Loading */}
      {loadingProfile && (
        <div className="flex items-center justify-center h-64">
          <Loader2 size={24} className="animate-spin text-[#7A8298]" />
        </div>
      )}

      {/* Error */}
      {profileError && (
        <QueryErrorState
          message={`Unable to load patient profile #${parsedPersonId}. Confirm the patient ID or try again.`}
          onRetry={() => void refetchProfile()}
          isRetrying={fetchingProfile}
        />
      )}

      {/* Profile data */}
      {profile && mergedProfile && (
        <>
          <PatientDemographicsCard
            patient={mergedProfile.patient}
            profile={mergedProfile}
            stats={profileStats}
            onDrillDown={(view, domain) => {
              setViewMode(view as ViewMode);
              if (domain) setDomainTab(domain as DomainTab);
            }}
          />

          {/* View controls */}
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <span className="text-sm font-semibold text-[#E8ECF4]">
              {hasAnyPartial
                ? `Clinical Events (${totalLoadedCount.toLocaleString()} of ${totalServerCount.toLocaleString()} loaded)`
                : `Clinical Events (${totalServerCount.toLocaleString()})`}
            </span>
            <div className="flex items-center gap-2 flex-wrap max-w-full">
              <div className="flex items-center gap-1 rounded-lg border border-[#1C1C48] bg-[#0A0A18] p-0.5 overflow-x-auto max-w-full">
                {VIEW_BUTTONS.filter((b) => {
                  if (b.mode === "imaging") {
                    if (!hasStats) return true;
                    return Math.max(profileStats.imaging_studies, profile.imaging?.length ?? 0) > 0;
                  }
                  if (b.mode === "genomics") {
                    if (!hasStats) return true;
                    return Math.max(profileStats.genomic_variants, profile.genomics?.length ?? 0) > 0;
                  }
                  if (b.mode === "similar" && !canViewFingerprint) return false;
                  return true;
                }).map(({ mode, icon, label }) => {
                  const tabCount =
                    hasStats && mode === "imaging"
                      ? Math.max(profileStats.imaging_studies, profile.imaging?.length ?? 0)
                      : hasStats && mode === "genomics"
                        ? Math.max(profileStats.genomic_variants, profile.genomics?.length ?? 0)
                        : hasStats && mode === "notes"
                          ? profileStats.notes
                          : null;
                  return (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => setViewMode(mode)}
                      className={cn(
                        "inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap",
                        viewMode === mode
                          ? "bg-[#2DD4BF]/10 text-[#2DD4BF]"
                          : "text-[#7A8298] hover:text-[#B4BAC8]",
                      )}
                    >
                      {icon}
                      <span>{label}</span>
                      {tabCount != null && (
                        <span
                          className={cn(
                            "text-xs",
                            viewMode === mode ? "text-[#2DD4BF]" : "text-[#9AA3BA]",
                          )}
                        >
                          ({tabCount})
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
              {viewMode === "list" && (
                <button
                  type="button"
                  onClick={() => void handleExportCsv()}
                  disabled={isExportingCsv}
                  aria-busy={isExportingCsv}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#2A2A60] px-3 py-1.5 text-xs text-[#7A8298] hover:text-[#E8ECF4] hover:border-[#4A5068] disabled:opacity-50 transition-colors"
                >
                  {isExportingCsv ? (
                    <Loader2 size={12} className="animate-spin" aria-hidden="true" />
                  ) : (
                    <Download size={12} aria-hidden="true" />
                  )}
                  {isExportingCsv ? "Exporting..." : "Export CSV"}
                </button>
              )}
              <button
                onClick={() => setPanelOpen(prev => !prev)}
                className="ml-auto px-3 py-1.5 rounded text-xs font-semibold"
                style={{ background: 'rgba(167,139,250,0.15)', color: '#a78bfa' }}
              >
                {panelOpen ? 'Close Panel' : 'Collaborate »'}
              </button>
            </div>
          </div>

          {csvExportError && (
            <div
              role="alert"
              className="rounded-lg border border-[#F0607A]/35 bg-[#F0607A]/10 px-4 py-2 text-xs text-[#F0607A]"
            >
              {csvExportError}
            </div>
          )}

          {viewMode === "briefing" && (
            <div className="space-y-4">
              <PartialEventsNotice
                contextLabel="Briefing"
                domains={["condition", "medication"]}
                domainStatus={domainStatus}
                onLoadDomain={(d) => void loadOlderForDomain(d)}
                onLoadDomains={(ds) => void loadOlderForDomains(ds)}
              />
              <PatientBriefing
                patientId={Number(personId)}
                profile={mergedProfile}
                onNavigate={(tab) => setViewMode(tab as ViewMode)}
              />
            </div>
          )}

          {viewMode === "timeline" && (
            <div className="space-y-4">
              <PartialEventsNotice
                contextLabel="Timeline"
                domains={ALL_EVENT_DOMAINS}
                domainStatus={domainStatus}
                onLoadDomain={(d) => void loadOlderForDomain(d)}
                onLoadDomains={(ds) => void loadOlderForDomains(ds)}
              />
              <PatientTimeline
                events={allEvents}
                observationPeriods={mergedProfile.observation_periods}
              />
            </div>
          )}

          {viewMode === "labs" && parsedPersonId && (
            <div className="space-y-4">
              <PartialEventsNotice
                contextLabel="Labs"
                domains={["measurement"]}
                domainStatus={domainStatus}
                onLoadDomain={(d) => void loadOlderForDomain(d)}
                onLoadDomains={(ds) => void loadOlderForDomains(ds)}
              />
              <PatientLabPanel events={allEvents} patientId={parsedPersonId} />
            </div>
          )}
          {viewMode === "visits" && parsedPersonId && (
            <div className="space-y-4">
              <PartialEventsNotice
                contextLabel="Visits"
                domains={ALL_EVENT_DOMAINS}
                domainStatus={domainStatus}
                onLoadDomain={(d) => void loadOlderForDomain(d)}
                onLoadDomains={(ds) => void loadOlderForDomains(ds)}
              />
              <PatientVisitView events={allEvents} patientId={parsedPersonId} />
            </div>
          )}
          {viewMode === "notes" && parsedPersonId && (
            <PatientNotesTab patientId={parsedPersonId} />
          )}

          {viewMode === "imaging" && parsedPersonId && (
            <PatientImagingTab studies={profile.imaging ?? []} patientId={parsedPersonId} />
          )}

          {viewMode === "genomics" && parsedPersonId && (
            <PatientGenomicsTab patientId={parsedPersonId} />
          )}

          {viewMode === "similar" && canViewFingerprint && parsedPersonId && (
            <SimilarPatientsTab patientId={parsedPersonId} />
          )}

          {viewMode === "list" && (
            <div className="space-y-4">
              <PartialEventsNotice
                contextLabel={
                  domainTab === "all"
                    ? "Clinical Events List"
                    : DOMAIN_TABS.find((t) => t.key === domainTab)?.label ?? "Clinical Events List"
                }
                domains={domainTab === "all" ? ALL_EVENT_DOMAINS : [domainTab]}
                domainStatus={domainStatus}
                onLoadDomain={(d) => void loadOlderForDomain(d)}
                onLoadDomains={(ds) => void loadOlderForDomains(ds)}
              />

              <div className="flex items-center gap-1 border-b border-[#1C1C48] overflow-x-auto">
                {DOMAIN_TABS.map((tab) => {
                  const loadedCount =
                    tab.key === "all"
                      ? totalLoadedCount
                      : domainStatus[tab.key].loaded;
                  const totalCount =
                    tab.key === "all"
                      ? totalServerCount
                      : domainStatus[tab.key].total;
                  const isPartial =
                    tab.key === "all"
                      ? hasAnyPartial
                      : domainStatus[tab.key].isPartial;
                  if (tab.key !== "all" && totalCount === 0) return null;
                  return (
                    <button
                      key={tab.key}
                      type="button"
                      onClick={() => setDomainTab(tab.key)}
                      className={cn(
                        "relative px-3 py-2 text-xs font-medium transition-colors whitespace-nowrap",
                        domainTab === tab.key
                          ? "text-[#2DD4BF]"
                          : "text-[#7A8298] hover:text-[#B4BAC8]",
                      )}
                    >
                      {tab.label}{" "}
                      <span
                        className={cn(
                          "text-xs",
                          domainTab === tab.key ? "text-[#2DD4BF]" : "text-[#9AA3BA]",
                        )}
                      >
                        {isPartial
                          ? `(${loadedCount.toLocaleString()}/${totalCount.toLocaleString()})`
                          : `(${totalCount.toLocaleString()})`}
                      </span>
                      {domainTab === tab.key && (
                        <div className="absolute bottom-0 left-0 right-0 h-0.5 bg-[#2DD4BF]" />
                      )}
                    </button>
                  );
                })}
              </div>

              {filteredEvents.length === 0 ? (
                <div className="flex items-center justify-center h-32 rounded-lg border border-dashed border-[#2A2A60] bg-[#10102A]">
                  <p className="text-sm text-[#7A8298]">No events in this category</p>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {filteredEvents.map((event, i) => (
                    <ClinicalEventCard key={i} event={event} />
                  ))}
                </div>
              )}
            </div>
          )}
        </>
      )}
    </div>

      <CollaborationPanel
        patientId={parsedPersonId!}
        domain={VIEW_TAB_TO_DOMAIN[viewMode]}
        isOpen={panelOpen}
        onClose={() => setPanelOpen(false)}
        initialTab={panelTab}
        initialRecordRef={panelRecordRef}
      />
    </div>
  );
}

// ---------------------------------------------------------------------------
// Category Pill
// ---------------------------------------------------------------------------

const CATEGORY_STYLES: Record<string, { label: string; bg: string; text: string; border: string }> = {
  oncology:        { label: "Oncology",     bg: "rgba(240, 96, 122, 0.12)", text: "#F0607A", border: "rgba(240, 96, 122, 0.25)" },
  surgical:        { label: "Surgical",     bg: "rgba(34, 211, 238, 0.12)", text: "#22D3EE", border: "rgba(34, 211, 238, 0.25)" },
  rare_disease:    { label: "Rare Disease", bg: "rgba(157, 117, 248, 0.12)", text: "#A78BFA", border: "rgba(157, 117, 248, 0.25)" },
  complex_medical: { label: "Medical",      bg: "rgba(0, 214, 143, 0.12)",  text: "#00D68F", border: "rgba(0, 214, 143, 0.25)" },
};

function CategoryPill({ category }: { category: string | null }) {
  const style = category ? CATEGORY_STYLES[category] : null;
  if (!style) return <span className="text-xs text-[var(--text-ghost)]">—</span>;
  return (
    <span
      className="inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium whitespace-nowrap"
      style={{ backgroundColor: style.bg, color: style.text, border: `1px solid ${style.border}` }}
    >
      {style.label}
    </span>
  );
}

// ---------------------------------------------------------------------------
// Patient List Landing
// ---------------------------------------------------------------------------

function PatientListLanding({
  navigate,
  recentProfiles,
  clearRecentProfiles,
}: {
  navigate: ReturnType<typeof useNavigate>;
  recentProfiles: { patientId: number; name: string; mrn: string; viewedAt: number }[];
  clearRecentProfiles: () => void;
}) {
  const [page, setPage] = useState(1);
  const [searchQuery, setSearchQuery] = useState("");
  const { data: patientList, isLoading } = usePatients(page, 25);
  const { data: searchResults, isLoading: searchLoading } = usePatientSearch(searchQuery);

  const isSearching = searchQuery.trim().length >= 1;
  const displayPatients = isSearching ? searchResults : patientList?.data;
  const loading = isSearching ? searchLoading : isLoading;

  function formatAge(dob: string | null): string {
    if (!dob) return "";
    const birth = new Date(dob);
    const diff = Date.now() - birth.getTime();
    return `${Math.floor(diff / 31557600000)}y`;
  }

  return (
    <div className="space-y-6">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="page-title">Patient Profiles</h1>
          <p className="page-subtitle">
            {patientList?.total ?? "..."} patients in registry
          </p>
        </div>
      </div>

      {/* Search bar */}
      <div className="relative max-w-md">
        <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-ghost)]" />
        <input
          type="text"
          value={searchQuery}
          onChange={(e) => { setSearchQuery(e.target.value); setPage(1); }}
          placeholder="Search by name, MRN, or condition..."
          className="w-full rounded-lg border border-[var(--border-default)] bg-[var(--surface-overlay)] pl-10 pr-4 py-2.5 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-ghost)] focus:border-[var(--border-focus)] focus:outline-none focus:ring-1 focus:ring-[var(--primary)]/30 transition-colors"
        />
        {searchQuery && (
          <button
            type="button"
            onClick={() => setSearchQuery("")}
            className="absolute right-3 top-1/2 -translate-y-1/2 text-[var(--text-ghost)] hover:text-[var(--text-secondary)]"
          >
            <X size={14} />
          </button>
        )}
      </div>

      {/* Recent Profiles */}
      {!isSearching && recentProfiles.length > 0 && (
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Clock size={14} className="text-[var(--text-muted)]" />
              <h2 className="text-sm font-semibold text-[var(--text-secondary)]">Recently Viewed</h2>
            </div>
            <button
              type="button"
              onClick={clearRecentProfiles}
              className="inline-flex items-center gap-1 text-xs text-[var(--text-ghost)] hover:text-[var(--text-muted)] transition-colors"
            >
              <X size={10} />
              Clear
            </button>
          </div>
          <div className="flex gap-2 overflow-x-auto pb-1">
            {recentProfiles.map((rp) => (
              <button
                key={rp.patientId}
                type="button"
                onClick={() => navigate(`/profiles/${rp.patientId}`)}
                className="flex items-center gap-2 shrink-0 rounded-lg border border-[var(--border-default)] bg-[var(--surface-raised)] px-3 py-2 text-left hover:border-[var(--primary-border)] hover:bg-[var(--primary-bg)] transition-colors"
              >
                <User size={14} className="text-[var(--primary)]" />
                <span className="text-sm font-medium text-[var(--text-primary)]">{rp.name}</span>
                <span className="text-xs text-[var(--text-muted)]">#{rp.patientId}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Patient table */}
      {loading ? (
        <div className="flex items-center justify-center h-48">
          <Loader2 size={24} className="animate-spin text-[var(--text-muted)]" />
        </div>
      ) : (
        <div className="rounded-lg border border-[var(--border-default)] overflow-hidden">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-[var(--border-default)] bg-[var(--surface-raised)]">
                <th className="text-left px-4 py-3 font-semibold text-[var(--text-secondary)]">Patient</th>
                <th className="text-left px-4 py-3 font-semibold text-[var(--text-secondary)]">MRN</th>
                <th className="text-left px-4 py-3 font-semibold text-[var(--text-secondary)]">Category</th>
                <th className="text-left px-4 py-3 font-semibold text-[var(--text-secondary)]">Age</th>
                <th className="text-left px-4 py-3 font-semibold text-[var(--text-secondary)]">Sex</th>
                <th className="text-left px-4 py-3 font-semibold text-[var(--text-secondary)]">Race / Ethnicity</th>
              </tr>
            </thead>
            <tbody>
              {(displayPatients ?? []).length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-12 text-center text-[var(--text-muted)]">
                    {isSearching ? "No patients match your search" : "No patients found"}
                  </td>
                </tr>
              ) : (
                (displayPatients ?? []).map((p) => (
                  <tr
                    key={p.id}
                    onClick={() => navigate(`/profiles/${p.id}`)}
                    className="border-b border-[var(--border-default)] hover:bg-[var(--primary-bg)] cursor-pointer transition-colors"
                  >
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-3">
                        <div className="flex items-center justify-center w-8 h-8 rounded-full bg-[var(--primary-bg)] shrink-0">
                          <User size={14} className="text-[var(--primary)]" />
                        </div>
                        <span className="font-medium text-[var(--text-primary)]">
                          {p.last_name}, {p.first_name}
                        </span>
                      </div>
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-[var(--text-muted)]">{p.mrn}</td>
                    <td className="px-4 py-3"><CategoryPill category={p.category ?? null} /></td>
                    <td className="px-4 py-3 text-[var(--text-secondary)]">{formatAge(p.date_of_birth)}</td>
                    <td className="px-4 py-3 text-[var(--text-secondary)]">{p.sex ?? "—"}</td>
                    <td className="px-4 py-3 text-[var(--text-muted)]">
                      {[p.race, p.ethnicity].filter(Boolean).join(" / ") || "—"}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* Pagination */}
      {!isSearching && patientList && patientList.last_page > 1 && (
        <div className="flex items-center justify-between">
          <span className="text-xs text-[var(--text-muted)]">
            Page {patientList.current_page} of {patientList.last_page}
          </span>
          <div className="flex gap-1">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => p - 1)}
              className="inline-flex items-center gap-1 rounded-md border border-[var(--border-default)] px-3 py-1.5 text-xs text-[var(--text-secondary)] hover:bg-[var(--surface-raised)] disabled:opacity-30 disabled:pointer-events-none transition-colors"
            >
              <ChevronLeft size={14} /> Prev
            </button>
            <button
              type="button"
              disabled={page >= patientList.last_page}
              onClick={() => setPage((p) => p + 1)}
              className="inline-flex items-center gap-1 rounded-md border border-[var(--border-default)] px-3 py-1.5 text-xs text-[var(--text-secondary)] hover:bg-[var(--surface-raised)] disabled:opacity-30 disabled:pointer-events-none transition-colors"
            >
              Next <ChevronRight size={14} />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
