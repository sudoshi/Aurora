import { useState, useMemo, useEffect } from "react";
import { Link } from "react-router-dom";
import { Loader2, Users, Download, ExternalLink } from "lucide-react";
import { cn } from "@/lib/utils";
import type { ClinicalCase } from "../../types/case";
import { usePatientProfile, usePatientStats } from "@/features/patient-profile/hooks/useProfiles";
import {
  PROFILE_VIEW_SECTIONS,
  PROFILE_EVENT_PAGE_LIMIT,
  downloadPatientEventsCsvFromServer,
} from "@/features/patient-profile/api/profileApi";
import {
  ALL_EVENT_DOMAINS,
  usePatientEventPages,
} from "@/features/patient-profile/hooks/usePatientEventPages";
import { PartialEventsNotice } from "@/features/patient-profile/components/PartialEventsNotice";
import { PatientDemographicsCard } from "@/features/patient-profile/components/PatientDemographicsCard";
import { PatientBriefing } from "@/features/patient-profile/components/PatientBriefing";
import { PatientTimeline } from "@/features/patient-profile/components/PatientTimeline";
import { PatientLabPanel } from "@/features/patient-profile/components/PatientLabPanel";
import { PatientVisitView } from "@/features/patient-profile/components/PatientVisitView";
import { PatientNotesTab } from "@/features/patient-profile/components/PatientNotesTab";
import PatientImagingTab from "@/features/patient-profile/components/PatientImagingTab";
import PatientGenomicsTab from "@/features/patient-profile/components/PatientGenomicsTab";
import { PatientsLikeThis } from "@/features/patient-profile/components/PatientsLikeThis";
import { ClinicalEventCard } from "@/features/patient-profile/components/ClinicalEventCard";
import { CollaborationPanel } from "@/features/patient-profile/components/CollaborationPanel";
import { VIEW_TAB_TO_DOMAIN } from "@/features/patient-profile/types/collaboration";
import { downloadEventsAsCsv } from "@/features/patient-profile/utils/csvExport";
import { VIEW_BUTTONS, DOMAIN_TABS, type ViewMode, type DomainTab } from "../caseDetail.utils";
import { CaseTemplatePanel } from "./CaseTemplatePanel";

interface CaseOverviewTabProps {
  clinicalCase: ClinicalCase;
  onEdit: () => void;
}

export function CaseOverviewTab({ clinicalCase, onEdit }: CaseOverviewTabProps) {
  const [viewMode, setViewMode] = useState<ViewMode>("briefing");
  const [domainTab, setDomainTab] = useState<DomainTab>("all");
  const [panelOpen, setPanelOpen] = useState(false);
  const [panelTab] = useState<"discuss" | "tasks" | "flags" | "decisions">("discuss");
  const [panelRecordRef, _setPanelRecordRef] = useState<string | undefined>();
  const [isExportingCsv, setIsExportingCsv] = useState(false);
  const [csvExportError, setCsvExportError] = useState<string | null>(null);

  // Fetch patient profile when case has a patient_id
  const patientId = clinicalCase.patient_id ?? null;
  const {
    data: profile,
    isLoading: loadingProfile,
    error: profileError,
    refetch: refetchProfile,
  } = usePatientProfile(patientId, PROFILE_VIEW_SECTIONS, {
    eventLimit: PROFILE_EVENT_PAGE_LIMIT,
  });
  const { data: profileStats, isError: statsError } = usePatientStats(patientId);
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
  } = usePatientEventPages(patientId, profile, PROFILE_EVENT_PAGE_LIMIT);

  const filteredEvents = useMemo(() => {
    if (domainTab === "all") return allEvents;
    return allEvents.filter((e) => e.domain === domainTab);
  }, [allEvents, domainTab]);

  const handleExportCsv = async () => {
    if (!profile || !patientId || isExportingCsv) return;
    const filename = `patient-${patientId}-${domainTab}.csv`;
    const selectedPartial =
      domainTab === "all" ? hasAnyPartial : domainStatus[domainTab].isPartial;

    setCsvExportError(null);

    if (supportsServerPagedEvents || selectedPartial) {
      setIsExportingCsv(true);
      try {
        await downloadPatientEventsCsvFromServer(patientId, domainTab, filename);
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

  // Keyboard shortcut: Cmd/Ctrl+Shift+C toggles collaboration panel (Overview tab only)
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.shiftKey && e.key.toLowerCase() === "c") {
        if (!patientId) return;
        e.preventDefault();
        setPanelOpen((prev) => !prev);
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [patientId]);

  return (
    <div className={`space-y-5 transition-all duration-300 ${panelOpen ? "mr-80" : ""}`}>
      {/* Board template fields, inline corrections, stage transitions, and case annotations */}
      <CaseTemplatePanel clinicalCase={clinicalCase} />

      {/* No patient linked */}
      {!clinicalCase.patient_id && (
        <div className="flex flex-col items-center justify-center rounded-lg border border-dashed border-[#2A2A60] bg-[#10102A] py-16">
          <Users size={32} className="mb-3 text-[var(--text-muted)]" />
          <h3 className="text-base font-semibold text-[#E8ECF4]">No Patient Linked</h3>
          <p className="mt-1 text-sm text-[#7A8298]">
            Link a patient to this case to view their full clinical profile here.
          </p>
          <button
            type="button"
            onClick={onEdit}
            className="mt-4 rounded-lg bg-[#2DD4BF] px-4 py-2 text-sm font-semibold text-[#0A0A18] transition-colors hover:bg-[#25B8A5]"
          >
            Link Patient
          </button>
        </div>
      )}

      {/* Loading profile */}
      {clinicalCase.patient_id && loadingProfile && (
        <div className="flex items-center justify-center py-16">
          <Loader2 size={24} className="animate-spin text-[var(--text-muted)]" />
        </div>
      )}

      {/* Profile error */}
      {clinicalCase.patient_id && profileError && (
        <div className="flex flex-col items-center justify-center py-16">
          <p className="text-sm text-[#F0607A]">Failed to load patient profile</p>
          <p className="mt-1 text-xs text-[#7A8298]">
            Patient #{clinicalCase.patient_id} may not exist.
          </p>
          <button
            type="button"
            onClick={() => void refetchProfile()}
            className="mt-4 rounded-lg border border-[#222256] bg-[#10102A] px-4 py-2 text-sm text-[#7A8298] transition-colors hover:border-[#2A2A60] hover:text-[#B4BAC8]"
          >
            Retry
          </button>
        </div>
      )}

      {/* Patient profile loaded */}
      {clinicalCase.patient_id && profile && mergedProfile && (
        <div className="space-y-5">
          {/* Demographics + open full profile link */}
          <div className="relative">
            <PatientDemographicsCard
              patient={mergedProfile.patient}
              profile={mergedProfile}
              stats={profileStats}
              onDrillDown={(view, domain) => {
                setViewMode(view as ViewMode);
                if (domain) setDomainTab(domain as DomainTab);
              }}
            />
            <Link
              to={`/profiles/${clinicalCase.patient_id}`}
              className="absolute right-3 top-3 flex items-center gap-1 text-xs text-[#7A8298] hover:text-[#2DD4BF] transition-colors"
              title="Open full profile"
            >
              <ExternalLink size={12} />
              Full profile
            </Link>
          </div>

          {/* View controls */}
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <span className="text-sm font-semibold text-[#E8ECF4]">
              {hasAnyPartial
                ? `Clinical Events (${totalLoadedCount.toLocaleString()} of ${totalServerCount.toLocaleString()} loaded)`
                : `Clinical Events (${totalServerCount.toLocaleString()})`}
            </span>
            <div className="flex items-center gap-2">
              <div className="flex items-center gap-1 rounded-lg border border-[#1C1C48] bg-[#0A0A18] p-0.5">
                {VIEW_BUTTONS.filter((b) => {
                  if (b.mode === "imaging") {
                    if (!hasStats) return true;
                    return Math.max(profileStats.imaging_studies, profile.imaging?.length ?? 0) > 0;
                  }
                  if (b.mode === "genomics") {
                    if (!hasStats) return true;
                    return Math.max(profileStats.genomic_variants, profile.genomics?.length ?? 0) > 0;
                  }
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
                onClick={() => setPanelOpen((prev) => !prev)}
                className="ml-auto px-3 py-1.5 rounded text-xs font-semibold"
                style={{ background: "rgba(167,139,250,0.15)", color: "#a78bfa" }}
              >
                {panelOpen ? "Close Panel" : "Collaborate »"}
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

          {/* Active view */}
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
                patientId={clinicalCase.patient_id}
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

          {viewMode === "labs" && (
            <div className="space-y-4">
              <PartialEventsNotice
                contextLabel="Labs"
                domains={["measurement"]}
                domainStatus={domainStatus}
                onLoadDomain={(d) => void loadOlderForDomain(d)}
                onLoadDomains={(ds) => void loadOlderForDomains(ds)}
              />
              <PatientLabPanel events={allEvents} patientId={clinicalCase.patient_id} />
            </div>
          )}

          {viewMode === "visits" && (
            <div className="space-y-4">
              <PartialEventsNotice
                contextLabel="Visits"
                domains={ALL_EVENT_DOMAINS}
                domainStatus={domainStatus}
                onLoadDomain={(d) => void loadOlderForDomain(d)}
                onLoadDomains={(ds) => void loadOlderForDomains(ds)}
              />
              <PatientVisitView events={allEvents} patientId={clinicalCase.patient_id} />
            </div>
          )}

          {viewMode === "notes" && (
            <PatientNotesTab patientId={clinicalCase.patient_id} />
          )}

          {viewMode === "imaging" && (
            <PatientImagingTab studies={profile.imaging ?? []} patientId={clinicalCase.patient_id} />
          )}

          {viewMode === "genomics" && (
            <PatientGenomicsTab patientId={clinicalCase.patient_id} />
          )}

          {viewMode === "similar" && (
            <PatientsLikeThis patientId={clinicalCase.patient_id} />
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
        </div>
      )}

      {/* Collaboration panel */}
      {clinicalCase.patient_id && (
        <CollaborationPanel
          patientId={clinicalCase.patient_id}
          domain={VIEW_TAB_TO_DOMAIN[viewMode]}
          isOpen={panelOpen}
          onClose={() => setPanelOpen(false)}
          initialTab={panelTab}
          initialRecordRef={panelRecordRef}
        />
      )}
    </div>
  );
}
