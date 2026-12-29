/**
 * StudyBrowser -- Grid of imaging study cards with filtering by modality/date.
 * Supports optional side-by-side comparison mode.
 */

import { useState, useMemo } from "react";
import { Link } from "react-router-dom";
import {
  ScanLine, Monitor, Ruler, ChevronDown, Filter,
  Loader2, Columns2,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { toast } from "@/components/ui/Toast";
import { imagingApi } from "../api/imagingApi";
import type { ImagingStudy, TimelineStudy } from "../types";

type AnyStudy = TimelineStudy | ImagingStudy;

const MODALITY_COLORS: Record<string, string> = {
  CT: "#60A5FA", MR: "#A78BFA", PT: "#F59E0B", US: "#2DD4BF",
  CR: "#7A8298", DX: "#7A8298", NM: "#F472B6",
};

function formatDate(d: string | null): string {
  if (!d) return "Unknown";
  return new Date(d).toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric" });
}

function getStudyDate(s: AnyStudy): string | null {
  return "study_date" in s ? (s.study_date as string | null) : null;
}

function getMeasurementCount(s: AnyStudy): number {
  if ("measurement_count" in s) return (s as TimelineStudy).measurement_count;
  if ("measurements_count" in s) return (s as ImagingStudy).measurements_count ?? 0;
  return 0;
}

function getBodyPart(s: AnyStudy): string | null {
  return ("body_part" in s ? s.body_part : null) ?? s.body_part_examined ?? null;
}

// ── Study Card ──────────────────────────────────────────────────────────

function StudyCard({ study, onCompare, compareSelected }: {
  study: AnyStudy;
  onCompare?: (s: AnyStudy) => void;
  compareSelected?: boolean;
}) {
  const color = MODALITY_COLORS[study.modality ?? ""] ?? "#7A8298";
  const mc = getMeasurementCount(study);

  return (
    <div className={cn(
      "group rounded-lg border bg-[#10102A] overflow-hidden transition-all hover:border-[#2A2A60]",
      compareSelected ? "border-[#9D75F8] ring-1 ring-[#9D75F8]/30" : "border-[#1C1C48]",
    )}>
      {/* Thumbnail placeholder */}
      <div className="relative aspect-[4/3] bg-[#0A0A18] flex items-center justify-center">
        <ScanLine size={28} className="text-[#16163A]" />

        {/* Modality badge */}
        <div
          className="absolute top-2 left-2 rounded px-2 py-0.5 text-[10px] font-bold"
          style={{ backgroundColor: `${color}22`, color }}
        >
          {study.modality ?? "?"}
        </div>

        {mc > 0 && (
          <div className="absolute top-2 right-2 flex items-center gap-1 rounded-full bg-[#2DD4BF]/15 px-2 py-0.5">
            <Ruler size={9} className="text-[#2DD4BF]" />
            <span className="text-[9px] font-semibold text-[#2DD4BF]">{mc}</span>
          </div>
        )}

        {/* Hover overlay */}
        <div className="absolute inset-0 bg-black/60 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-2">
          <Link
            to={`/imaging/studies/${study.id}`}
            className="inline-flex items-center gap-1.5 rounded-md bg-[#2DD4BF] px-3 py-1.5 text-xs font-semibold text-[#0A0A18] hover:bg-[#26B8A5]"
          >
            <ScanLine size={12} /> Details
          </Link>
          <button
            type="button"
            onClick={async (e) => {
              e.stopPropagation();
              const status = await imagingApi.createViewerSession();
              if (status === "connected") {
                window.open(
                  `/ohif/viewer?StudyInstanceUIDs=${encodeURIComponent(study.study_instance_uid)}`,
                  "_blank",
                  "noopener,noreferrer",
                );
              } else if (status === "not_connected") {
                toast.warning("Imaging viewer is not connected");
              } else {
                toast.error("Unable to authorize imaging viewer session");
              }
            }}
            className="inline-flex items-center gap-1.5 rounded-md bg-[#60A5FA] px-3 py-1.5 text-xs font-semibold text-[#0A0A18] hover:bg-[#3B82F6]"
          >
            <Monitor size={12} /> OHIF
          </button>
          {onCompare && (
            <button
              type="button"
              onClick={(e) => { e.stopPropagation(); onCompare(study); }}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold",
                compareSelected
                  ? "bg-[#9D75F8] text-[#0A0A18]"
                  : "bg-[#1C1C48] text-[#B4BAC8] hover:bg-[#222256]",
              )}
            >
              <Columns2 size={12} /> {compareSelected ? "Selected" : "Compare"}
            </button>
          )}
        </div>
      </div>

      <div className="px-3 py-2.5 space-y-1">
        <p className="text-xs font-medium text-[#E8ECF4] truncate">
          {study.study_description ?? getBodyPart(study) ?? "DICOM Study"}
        </p>
        <div className="flex items-center justify-between">
          <p className="text-[10px] text-[var(--text-muted)]">{formatDate(getStudyDate(study))}</p>
          <p className="text-[10px] text-[var(--text-muted)]">{study.num_series}s · {study.num_images}i</p>
        </div>
      </div>
    </div>
  );
}

// ── Main Component ──────────────────────────────────────────────────────

interface StudyBrowserProps {
  studies: AnyStudy[];
  isLoading?: boolean;
  onCompareSelect?: (pair: [AnyStudy, AnyStudy]) => void;
  title?: string;
}

export default function StudyBrowser({ studies, isLoading, onCompareSelect, title }: StudyBrowserProps) {
  const [modalityFilter, setModalityFilter] = useState("all");
  const [sortBy, setSortBy] = useState<"date" | "modality">("date");
  const [compareSelection, setCompareSelection] = useState<AnyStudy[]>([]);

  const modalities = useMemo(() => {
    const set = new Set<string>();
    studies.forEach((s) => { if (s.modality) set.add(s.modality); });
    return Array.from(set).sort();
  }, [studies]);

  const filtered = useMemo(() => {
    const result = modalityFilter === "all"
      ? [...studies]
      : studies.filter((s) => s.modality === modalityFilter);

    if (sortBy === "date") {
      result.sort((a, b) => (getStudyDate(b) ?? "").localeCompare(getStudyDate(a) ?? ""));
    } else {
      result.sort((a, b) => (a.modality ?? "").localeCompare(b.modality ?? ""));
    }
    return result;
  }, [studies, modalityFilter, sortBy]);

  const handleCompareToggle = (study: AnyStudy) => {
    setCompareSelection((prev) => {
      if (prev.find((s) => s.id === study.id)) {
        return prev.filter((s) => s.id !== study.id);
      }
      const next = [...prev, study].slice(-2);
      if (next.length === 2 && onCompareSelect) {
        onCompareSelect(next as [AnyStudy, AnyStudy]);
      }
      return next;
    });
  };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-16">
        <Loader2 size={24} className="animate-spin text-[#60A5FA]" />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Header + Filters */}
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <h3 className="text-sm font-semibold text-[#E8ECF4] flex items-center gap-2">
          <ScanLine size={14} className="text-[#60A5FA]" />
          {title ?? `Imaging Studies (${studies.length})`}
        </h3>

        <div className="flex items-center gap-2">
          {modalities.length > 1 && (
            <div className="relative">
              <Filter size={10} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[var(--text-muted)]" />
              <select
                value={modalityFilter}
                onChange={(e) => setModalityFilter(e.target.value)}
                className="appearance-none rounded-md border border-[#1C1C48] bg-[#0A0A18] pl-7 pr-6 py-1.5 text-[10px] text-[#B4BAC8] focus:outline-none focus:border-[#60A5FA]"
              >
                <option value="all">All ({studies.length})</option>
                {modalities.map((m) => (
                  <option key={m} value={m}>
                    {m} ({studies.filter((s) => s.modality === m).length})
                  </option>
                ))}
              </select>
              <ChevronDown size={10} className="absolute right-2 top-1/2 -translate-y-1/2 text-[var(--text-muted)] pointer-events-none" />
            </div>
          )}

          <div className="flex items-center gap-0.5 rounded-md border border-[#1C1C48] bg-[#0A0A18] p-0.5">
            {(["date", "modality"] as const).map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setSortBy(s)}
                className={cn(
                  "px-2.5 py-1 text-[10px] rounded transition-colors",
                  sortBy === s ? "bg-[#60A5FA]/10 text-[#60A5FA] font-medium" : "text-[var(--text-muted)] hover:text-[#7A8298]",
                )}
              >
                {s === "date" ? "Date" : "Modality"}
              </button>
            ))}
          </div>

          {onCompareSelect && compareSelection.length > 0 && (
            <div className="flex items-center gap-1.5 text-[10px] text-[#9D75F8]">
              <Columns2 size={10} />
              {compareSelection.length}/2
              <button
                type="button"
                onClick={() => setCompareSelection([])}
                className="text-[var(--text-muted)] hover:text-[#7A8298] ml-1"
              >
                clear
              </button>
            </div>
          )}
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="flex items-center justify-center py-16 rounded-lg border border-dashed border-[#2A2A60] bg-[#10102A]">
          <p className="text-sm text-[var(--text-muted)]">No imaging studies found</p>
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3">
          {filtered.map((study) => (
            <StudyCard
              key={study.id}
              study={study}
              onCompare={onCompareSelect ? handleCompareToggle : undefined}
              compareSelected={compareSelection.some((s) => s.id === study.id)}
            />
          ))}
        </div>
      )}
    </div>
  );
}
