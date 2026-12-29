import { ArrowLeft, Pencil } from "lucide-react";
import type { NavigateFunction } from "react-router-dom";
import type { ClinicalCase } from "../../types/case";

interface CaseHeaderProps {
  clinicalCase: ClinicalCase;
  statusColors: { bg: string; text: string };
  specialtyColor: string;
  urgencyColor: string;
  navigate: NavigateFunction;
  onEdit: () => void;
}

export function CaseHeader({
  clinicalCase,
  statusColors,
  specialtyColor,
  urgencyColor,
  navigate,
  onEdit,
}: CaseHeaderProps) {
  return (
    <div>
      <button
        type="button"
        onClick={() => navigate("/cases")}
        className="mb-4 inline-flex items-center gap-1.5 text-xs text-[var(--text-muted)] transition-colors hover:text-[#7A8298]"
      >
        <ArrowLeft size={12} />
        Back to Cases
      </button>

      <div className="flex items-start justify-between">
        <div>
          <h1 className="text-2xl font-bold text-[#E8ECF4]">
            {clinicalCase.title}
          </h1>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <span
              className="inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-medium capitalize"
              style={{ backgroundColor: statusColors.bg, color: statusColors.text }}
            >
              {clinicalCase.status.replace(/_/g, " ")}
            </span>
            <span
              className="inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider"
              style={{ backgroundColor: `${specialtyColor}15`, color: specialtyColor }}
            >
              {clinicalCase.specialty.replace(/_/g, " ")}
            </span>
            <span
              className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-medium"
              style={{ backgroundColor: `${urgencyColor}15`, color: urgencyColor }}
            >
              <span
                className="inline-block h-1.5 w-1.5 rounded-full"
                style={{ backgroundColor: urgencyColor }}
              />
              {clinicalCase.urgency}
            </span>
            {clinicalCase.state && (
              <span className="inline-flex items-center rounded-full border border-[#60A5FA]/30 bg-[#60A5FA]/10 px-2 py-0.5 text-[10px] font-medium capitalize text-[#60A5FA]">
                {clinicalCase.state.replace(/_/g, " ")}
              </span>
            )}
          </div>
        </div>

        {clinicalCase.can_update !== false && (
          <button
            type="button"
            onClick={onEdit}
            className="inline-flex items-center gap-2 rounded-lg border border-[#222256] bg-[#10102A] px-3 py-2 text-sm text-[#7A8298] transition-colors hover:border-[#2A2A60] hover:text-[#B4BAC8]"
          >
            <Pencil size={14} />
            Edit
          </button>
        )}
      </div>
    </div>
  );
}
