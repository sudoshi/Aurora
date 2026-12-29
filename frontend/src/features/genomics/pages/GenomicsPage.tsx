import { useState, useRef, type KeyboardEvent } from "react";
import { useNavigate } from "react-router-dom";
import {
  Dna,
  Upload,
  FileText,
  Loader2,
  TrendingUp,
  CheckCircle2,
  Clock,
  Activity,
  Users,
  Database,
} from "lucide-react";
import {
  useGenomicsStats,
  useGenomicUploads,
  useDeleteUpload,
  useAnnotateClinVar,
} from "../hooks/useGenomics";
import type { GenomicUpload } from "../types";
import { UploadDialog } from "../components/UploadDialog";
import { ClinVarPanel } from "../components/ClinVarPanel";
import { GenomicUploadsTable } from "../components/GenomicUploadsTable";
import { Modal } from "@/components/ui/Modal";
import { QueryErrorState } from "@/components/ui/QueryErrorState";
import { useAuthStore } from "@/stores/authStore";

type Tab = "uploads" | "clinvar";

const TABS: { id: Tab; label: string; icon: typeof Database }[] = [
  { id: "uploads", label: "Uploads", icon: FileText },
  { id: "clinvar", label: "ClinVar Reference", icon: Database },
];

function apiErrorMessage(error: unknown): string {
  const maybe = error as {
    response?: { status?: number; data?: { message?: string } };
    message?: string;
  };
  if (maybe.response?.status === 403) {
    return (
      maybe.response.data?.message ??
      "Only the uploader or an administrator can delete this upload."
    );
  }
  return maybe.response?.data?.message ?? maybe.message ?? "Request failed";
}

export default function GenomicsPage() {
  const navigate = useNavigate();
  const currentUser = useAuthStore((s) => s.user);
  const isAdminUser = useAuthStore((s) => s.isAdmin)();
  const [showUpload, setShowUpload] = useState(false);
  const [activeTab, setActiveTab] = useState<Tab>("uploads");
  const [uploadsPageNum, setUploadsPageNum] = useState(1);
  const [annotatingId, setAnnotatingId] = useState<number | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<GenomicUpload | null>(null);
  const [clinvarGeneFilter, setClinvarGeneFilter] = useState("");
  const [actionNotice, setActionNotice] = useState<{
    type: "success" | "warning" | "error";
    text: string;
  } | null>(null);
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const { data: stats, isLoading: statsLoading } = useGenomicsStats();
  const {
    data: uploadsPage,
    isLoading: uploadsLoading,
    isError: uploadsError,
    isFetching: uploadsFetching,
    refetch: refetchUploads,
  } = useGenomicUploads({
    page: uploadsPageNum,
    per_page: 20,
  });
  const deleteUpload = useDeleteUpload();
  const annotate = useAnnotateClinVar();

  const handleTabKeyDown = (e: KeyboardEvent<HTMLButtonElement>, idx: number) => {
    let nextIdx: number | null = null;
    if (e.key === "ArrowRight") nextIdx = (idx + 1) % TABS.length;
    else if (e.key === "ArrowLeft") nextIdx = (idx - 1 + TABS.length) % TABS.length;
    else if (e.key === "Home") nextIdx = 0;
    else if (e.key === "End") nextIdx = TABS.length - 1;

    if (nextIdx !== null) {
      e.preventDefault();
      setActiveTab(TABS[nextIdx].id);
      tabRefs.current[nextIdx]?.focus();
    }
  };

  const handleAnnotate = (upload: GenomicUpload) => {
    setActionNotice(null);
    setAnnotatingId(upload.id);
    annotate.mutate(upload.id, {
      onSuccess: ({ result }) => {
        setActionNotice({
          type: result.annotated > 0 ? "success" : "warning",
          text:
            result.annotated > 0
              ? `Annotated ${result.annotated.toLocaleString()} variants for ${upload.filename}.`
              : `No variants required annotation for ${upload.filename}.`,
        });
      },
      onError: (error) => {
        setActionNotice({ type: "error", text: apiErrorMessage(error) });
      },
      onSettled: () => setAnnotatingId(null),
    });
  };

  const noticeClass =
    actionNotice?.type === "success"
      ? "border-[#2DD4BF]/30 bg-[#2DD4BF]/10 text-[#2DD4BF]"
      : actionNotice?.type === "warning"
        ? "border-amber-400/30 bg-amber-400/10 text-amber-300"
        : "border-[#F0607A]/30 bg-[#F0607A]/10 text-[#F0607A]";

  const metricCards = stats
    ? [
        { label: "Total Uploads", value: stats.total_uploads, icon: Upload, color: "#60A5FA" },
        { label: "Total Variants", value: (stats.total_variants ?? 0).toLocaleString(), icon: Dna, color: "#A78BFA" },
        { label: "OMOP Mapped", value: (stats.mapped_variants ?? 0).toLocaleString(), icon: CheckCircle2, color: "#2DD4BF" },
        { label: "Pending Review", value: (stats.review_required ?? 0).toLocaleString(), icon: Clock, color: "#F59E0B" },
      ]
    : [];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between gap-4 flex-wrap">
        <div>
          <h1 className="text-2xl font-bold text-[#E8ECF4]">Molecular Genomics</h1>
          <p className="mt-1 text-sm text-[var(--text-muted)]">
            Variant ingestion, OMOP mapping, and cohort genomic criteria
          </p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={() => navigate("/genomics/analysis")}
            className="inline-flex items-center gap-2 rounded-lg border border-[#222256] bg-[#10102A] px-4 py-2.5 text-sm font-medium text-[#B4BAC8] hover:text-[#E8ECF4] hover:border-[#2A2A60] transition-colors"
          >
            <Activity size={16} aria-hidden="true" />
            Analysis Suite
          </button>
          <button
            type="button"
            onClick={() => navigate("/genomics/tumor-board")}
            className="inline-flex items-center gap-2 rounded-lg border border-[#222256] bg-[#10102A] px-4 py-2.5 text-sm font-medium text-[#B4BAC8] hover:text-[#E8ECF4] hover:border-[#2A2A60] transition-colors"
          >
            <Users size={16} aria-hidden="true" />
            Tumor Board
          </button>
          <button
            type="button"
            onClick={() => setShowUpload(true)}
            className="inline-flex items-center gap-2 rounded-lg bg-[#2DD4BF] px-4 py-2.5 text-sm font-medium text-[#0A0A18] hover:bg-[#26B8A5] transition-colors"
          >
            <Upload size={16} aria-hidden="true" />
            Upload Variants
          </button>
        </div>
      </div>

      {/* Stats bar */}
      {statsLoading ? (
        <div className="flex items-center gap-2 text-[var(--text-muted)]">
          <Loader2 size={14} className="animate-spin" aria-hidden="true" />
          <span className="text-sm">Loading stats...</span>
        </div>
      ) : (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {metricCards.map((card) => (
            <div
              key={card.label}
              className="flex items-center gap-3 rounded-lg border border-[#1C1C48] bg-[#10102A] px-4 py-3"
            >
              <div
                className="flex items-center justify-center w-8 h-8 rounded-md flex-shrink-0"
                style={{ backgroundColor: `${card.color}18` }}
              >
                <card.icon size={16} style={{ color: card.color }} aria-hidden="true" />
              </div>
              <div>
                <p
                  className="text-lg font-semibold font-['IBM_Plex_Mono',monospace]"
                  style={{ color: card.color }}
                >
                  {card.value}
                </p>
                <p className="text-[10px] text-[var(--text-muted)] uppercase tracking-wider">
                  {card.label}
                </p>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Top Genes */}
      {stats && stats.top_genes && Object.keys(stats.top_genes).length > 0 && (
        <div className="rounded-lg border border-[#1C1C48] bg-[#10102A] p-4">
          <div className="flex items-center gap-2 mb-3">
            <TrendingUp size={14} className="text-[#2DD4BF]" aria-hidden="true" />
            <h2 className="text-sm font-semibold text-[#E8ECF4]">Top Mutated Genes</h2>
          </div>
          <div className="flex flex-wrap gap-2">
            {Object.entries(stats.top_genes).map(([gene, count]) => (
              <button
                key={gene}
                type="button"
                onClick={() => {
                  setClinvarGeneFilter(gene);
                  setActiveTab("clinvar");
                }}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-[#2DD4BF]/10 hover:bg-[#2DD4BF]/20 border border-[#2DD4BF]/30 hover:border-[#2DD4BF]/50 rounded-full text-xs text-[#2DD4BF] transition-colors"
              >
                <Dna size={10} aria-hidden="true" />
                {gene}
                <span className="text-[#2DD4BF]/70">{(count ?? 0).toLocaleString()}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {actionNotice && (
        <div
          role={actionNotice.type === "error" ? "alert" : "status"}
          className={`rounded-lg border p-4 text-sm ${noticeClass}`}
        >
          {actionNotice.text}
        </div>
      )}

      {/* Accessible tab bar */}
      <div className="border-b border-[#1C1C48]">
        <div role="tablist" aria-label="Genomics sections" className="flex gap-0 overflow-x-auto">
          {TABS.map((tab, idx) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                ref={(el) => {
                  tabRefs.current[idx] = el;
                }}
                id={`genomics-tab-${tab.id}`}
                type="button"
                role="tab"
                aria-selected={active}
                aria-controls={`genomics-panel-${tab.id}`}
                tabIndex={active ? 0 : -1}
                onClick={() => setActiveTab(tab.id)}
                onKeyDown={(e) => handleTabKeyDown(e, idx)}
                className={`inline-flex items-center gap-2 whitespace-nowrap shrink-0 px-4 py-2.5 text-sm font-medium border-b-2 transition-colors ${
                  active
                    ? "border-[#2DD4BF] text-[#2DD4BF]"
                    : "border-transparent text-[var(--text-muted)] hover:text-[#E8ECF4]"
                }`}
              >
                <tab.icon size={14} aria-hidden="true" />
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      <div
        id={`genomics-panel-${activeTab}`}
        role="tabpanel"
        aria-labelledby={`genomics-tab-${activeTab}`}
      >
        {activeTab === "uploads" && (
          uploadsError ? (
            <QueryErrorState
              message="Unable to load genomic uploads. Please try again."
              onRetry={() => void refetchUploads()}
              isRetrying={uploadsFetching}
            />
          ) : (
            <GenomicUploadsTable
              uploadsPage={uploadsPage}
              isLoading={uploadsLoading}
              pageNum={uploadsPageNum}
              onPageChange={setUploadsPageNum}
              currentUserId={currentUser?.id}
              isAdminUser={isAdminUser}
              annotatingId={annotatingId}
              isAnnotating={annotate.isPending}
              onAnnotate={handleAnnotate}
              onRequestDelete={(upload) => {
                setActionNotice(null);
                setDeleteTarget(upload);
              }}
            />
          )
        )}

        {activeTab === "clinvar" && <ClinVarPanel initialGene={clinvarGeneFilter} />}
      </div>

      {showUpload && <UploadDialog onClose={() => setShowUpload(false)} />}

      <Modal
        open={deleteTarget !== null}
        onClose={() => setDeleteTarget(null)}
        title="Delete Genomic Upload"
        size="sm"
        footer={
          <>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => setDeleteTarget(null)}
            >
              Cancel
            </button>
            <button
              type="button"
              className="btn btn-danger btn-sm"
              disabled={deleteUpload.isPending}
              onClick={() => {
                if (!deleteTarget) return;
                const targetName = deleteTarget.filename;
                deleteUpload.mutate(deleteTarget.id, {
                  onSuccess: () => {
                    setDeleteTarget(null);
                    setActionNotice({
                      type: "success",
                      text: `Deleted upload ${targetName}.`,
                    });
                  },
                  onError: (error) => {
                    setDeleteTarget(null);
                    setActionNotice({
                      type: "error",
                      text: apiErrorMessage(error),
                    });
                  },
                });
              }}
            >
              {deleteUpload.isPending ? "Deleting..." : "Delete"}
            </button>
          </>
        }
      >
        <p className="text-sm text-[var(--text-secondary)]">
          Permanently delete{" "}
          <span className="font-mono text-[var(--text-primary)]">{deleteTarget?.filename}</span>{" "}
          and its staged upload records? This action cannot be undone.
        </p>
      </Modal>
    </div>
  );
}
