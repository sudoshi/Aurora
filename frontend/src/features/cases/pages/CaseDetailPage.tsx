import { useState } from "react";
import { useParams, useNavigate, useSearchParams } from "react-router-dom";
import { ArrowLeft, Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { useCase, useUpdateCaseWithMeta } from "../hooks/useCases";
import { CaseForm } from "../components/CaseForm";
import { CaseTeamPanel } from "../components/CaseTeamPanel";
import type { CaseAgendaSession, UpdateCaseData } from "../types/case";
import { AbbyDecisionDraft } from "@/features/abby-ai/components/AbbyDecisionDraft";
import { DecisionCapture } from "@/features/collaboration/components/DecisionCapture";
import { useDecisions } from "@/features/collaboration/hooks/useDecisions";
import {
  STATUS_COLORS, SPECIALTY_COLORS, URGENCY_COLORS, TABS,
} from "./caseDetail.utils";
import { CaseHeader } from "./caseDetail/CaseHeader";
import { CaseContextPanel } from "./caseDetail/CaseContextPanel";
import { CaseOverviewTab } from "./caseDetail/CaseOverviewTab";
import { DocumentsTab } from "./caseDetail/DocumentsTab";

function CaseDecisionsTab({
  caseId,
  agendaSessions,
  templateSlug,
}: {
  caseId: number;
  agendaSessions: CaseAgendaSession[];
  templateSlug?: string | null;
}) {
  const { data: decisionsPage, isLoading } = useDecisions({ case_id: caseId });
  const decisions = decisionsPage?.data ?? [];

  return (
    <div className="space-y-6">
      <div className="space-y-3">
        <h2 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
          AI Decision Draft
        </h2>
        <AbbyDecisionDraft caseId={caseId} />
      </div>

      {isLoading ? (
        <div className="flex items-center justify-center py-8">
          <Loader2 size={20} className="animate-spin text-[var(--text-muted)]" />
        </div>
      ) : (
        <DecisionCapture
          caseId={caseId}
          decisions={decisions}
          agendaSessions={agendaSessions}
          templateSlug={templateSlug}
        />
      )}
    </div>
  );
}

// ── Main page ────────────────────────────────────────────────────────────────

export default function CaseDetailPage() {
  const { id } = useParams<{ id: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const caseId = parseInt(id ?? "0", 10);

  const { data: clinicalCase, isLoading } = useCase(caseId);
  const updateCase = useUpdateCaseWithMeta();

  const initialTab = searchParams.get("tab") || "overview";
  const [activeTab, setActiveTab] = useState(
    TABS.some((t) => t.id === initialTab) ? initialTab : "overview",
  );
  const [showEditForm, setShowEditForm] = useState(false);
  const [saveWarnings, setSaveWarnings] = useState<string[]>([]);

  const handleTabChange = (tabId: string) => {
    setActiveTab(tabId);
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      if (tabId === "overview") next.delete("tab");
      else next.set("tab", tabId);
      return next;
    }, { replace: true });
  };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-24">
        <Loader2 size={24} className="animate-spin text-[var(--text-muted)]" />
      </div>
    );
  }

  if (!clinicalCase) {
    return (
      <div className="flex flex-col items-center justify-center py-24">
        <h2 className="text-lg font-semibold text-[#E8ECF4]">Case not found</h2>
        <p className="mt-1 text-sm text-[#7A8298]">
          The case you are looking for does not exist.
        </p>
        <button
          type="button"
          onClick={() => navigate("/cases")}
          className="mt-4 inline-flex items-center gap-2 rounded-lg border border-[#222256] bg-[#10102A] px-4 py-2 text-sm text-[#7A8298] transition-colors hover:text-[#B4BAC8]"
        >
          <ArrowLeft size={14} />
          Back to Cases
        </button>
      </div>
    );
  }

  const statusColors = STATUS_COLORS[clinicalCase.status] ?? { bg: "#2A2A6020", text: "#9AA3BA" };
  const specialtyColor = SPECIALTY_COLORS[clinicalCase.specialty] ?? "#9AA3BA";
  const urgencyColor = URGENCY_COLORS[clinicalCase.urgency] ?? "#9AA3BA";

  const handleUpdate = (data: UpdateCaseData) => {
    setSaveWarnings([]);
    updateCase.mutate(
      { id: caseId, data },
      {
        onSuccess: ({ warnings }) => {
          setShowEditForm(false);
          setSaveWarnings(warnings);
        },
      },
    );
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <CaseHeader
        clinicalCase={clinicalCase}
        statusColors={statusColors}
        specialtyColor={specialtyColor}
        urgencyColor={urgencyColor}
        navigate={navigate}
        onEdit={() => setShowEditForm(true)}
      />

      {saveWarnings.length > 0 && (
        <div
          role="status"
          className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs text-amber-200 space-y-1"
        >
          <p className="font-semibold text-amber-300">Case updated with warnings</p>
          <ul className="list-disc pl-5 space-y-0.5">
            {saveWarnings.map((w, idx) => (
              <li key={`${idx}-${w}`}>{w}</li>
            ))}
          </ul>
        </div>
      )}

      {/* Collapsible case context */}
      <CaseContextPanel clinicalCase={clinicalCase} />

      {/* Tab bar */}
      <div className="tab-bar" role="tablist">
        {TABS.map((tab) => (
          <button
            key={tab.id}
            className={cn("tab-item", activeTab === tab.id && "active")}
            onClick={() => handleTabChange(tab.id)}
            role="tab"
            aria-selected={activeTab === tab.id}
          >
            <span className="mr-2 inline-flex">{tab.icon}</span>
            {tab.label}
          </button>
        ))}
      </div>

      {/* Tab content */}
      {activeTab === "overview" && (
        <CaseOverviewTab
          clinicalCase={clinicalCase}
          onEdit={() => setShowEditForm(true)}
        />
      )}
      {activeTab === "decisions" && (
        <CaseDecisionsTab
          caseId={caseId}
          agendaSessions={clinicalCase.agenda_sessions ?? []}
          templateSlug={clinicalCase.template?.slug ?? null}
        />
      )}
      {activeTab === "documents" && <DocumentsTab caseId={caseId} />}
      {activeTab === "team" && (
        <CaseTeamPanel
          caseId={caseId}
          createdBy={clinicalCase.created_by}
          teamMembers={clinicalCase.team_members ?? []}
        />
      )}

      {/* Edit modal */}
      {showEditForm && (
        <CaseForm
          clinicalCase={clinicalCase}
          isPending={updateCase.isPending}
          onSubmit={handleUpdate}
          onClose={() => setShowEditForm(false)}
        />
      )}
    </div>
  );
}
