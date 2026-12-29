import { useState } from "react";
import { Brain, RefreshCw, Loader2, Sparkles, AlertTriangle } from "lucide-react";
import { useGenomicBriefing } from "../hooks/useGenomics";
import { isSyntheticBeta } from "@/lib/syntheticBeta";
import type {
  GenomicBriefingRequest,
  GenomicBriefingResponse,
} from "../types";

interface GenomicBriefingProps {
  briefingData: GenomicBriefingRequest;
  disabledReason?: string | null;
}

export function GenomicBriefing({
  briefingData,
  disabledReason,
}: GenomicBriefingProps) {
  const briefingMutation = useGenomicBriefing();
  const [response, setResponse] = useState<GenomicBriefingResponse | null>(null);
  const [requestError, setRequestError] = useState<string | null>(null);

  const syntheticBeta = isSyntheticBeta();
  const effectiveDisabledReason = syntheticBeta
    ? "AI genomic briefing is disabled in the synthetic preview environment."
    : disabledReason ?? null;

  const hasVariantsForBriefing = briefingData.variants.length > 0;
  const isDisabled =
    briefingMutation.isPending ||
    Boolean(effectiveDisabledReason) ||
    !hasVariantsForBriefing;

  const handleGenerate = () => {
    if (isDisabled) return;
    setRequestError(null);
    briefingMutation.mutate(briefingData, {
      onSuccess: (data) => {
        setResponse(data);
        setRequestError(null);
      },
      onError: () => {
        setRequestError("Unable to generate genomic briefing right now. Please try again.");
      },
    });
  };

  const isLoading = briefingMutation.isPending;
  const briefing = response;
  const errorMessage = briefing?.error || requestError;

  return (
    <div className="rounded-lg border border-[#A78BFA]/30 bg-[#A78BFA]/5 p-4">
      {/* Header */}
      <div className="flex items-center justify-between gap-2 mb-3 flex-wrap">
        <div className="flex items-center gap-2">
          <div className="flex items-center justify-center w-7 h-7 rounded-full bg-[#A78BFA]/15">
            <Brain size={14} className="text-[#A78BFA]" aria-hidden="true" />
          </div>
          <h3 className="text-sm font-semibold text-[#E8ECF4]">Genomic Summary</h3>
          <span className="text-[10px] text-[#A78BFA] font-medium">
            Abby AI · Advisory (RUO)
          </span>
        </div>
        <button
          type="button"
          onClick={handleGenerate}
          disabled={isDisabled}
          className="inline-flex items-center gap-1.5 rounded-md border border-[#A78BFA]/30 bg-[#A78BFA]/10 px-2.5 py-1 text-xs font-medium text-[#C4B5FD] hover:bg-[#A78BFA]/20 transition-colors disabled:opacity-45 disabled:cursor-not-allowed"
        >
          {briefing ? (
            <>
              <RefreshCw size={11} className={isLoading ? "animate-spin" : ""} aria-hidden="true" />
              Regenerate
            </>
          ) : (
            <>
              <Sparkles size={11} aria-hidden="true" />
              Generate Briefing
            </>
          )}
        </button>
      </div>

      {/* Disabled explanation */}
      {effectiveDisabledReason && (
        <div
          role="note"
          className="flex items-start gap-2 rounded-md border border-[#F59E0B]/30 bg-[#F59E0B]/10 px-3 py-2 text-xs text-[#FCD34D]"
        >
          <AlertTriangle size={14} className="mt-0.5 shrink-0" aria-hidden="true" />
          <span>{effectiveDisabledReason}</span>
        </div>
      )}

      {/* Loading */}
      {!effectiveDisabledReason && isLoading && !briefing && (
        <div className="flex items-center gap-2 py-4">
          <Loader2 size={16} className="animate-spin text-[#A78BFA]" aria-hidden="true" />
          <span className="text-sm text-[#7A8298]">Generating genomic briefing...</span>
        </div>
      )}

      {/* Result */}
      {!effectiveDisabledReason && briefing && !briefing.error && (
        <div className="space-y-2">
          <p className="text-sm text-[#B4BAC8] leading-relaxed whitespace-pre-wrap">
            {briefing.briefing}
          </p>
          <div className="flex items-center gap-3 flex-wrap text-[10px] text-[var(--text-muted)]">
            <span>
              {briefing.actionable_count} recorded P/LP / {briefing.variant_count} total variants
            </span>
            {briefing.generated_at && (
              <span>
                Generated{" "}
                {new Date(briefing.generated_at).toLocaleString("en-US", {
                  month: "short",
                  day: "numeric",
                  hour: "numeric",
                  minute: "2-digit",
                })}
              </span>
            )}
          </div>
        </div>
      )}

      {/* Error */}
      {!effectiveDisabledReason && errorMessage && (
        <div role="alert" className="flex items-center gap-2 py-2">
          <span className="text-sm text-[#F0607A]">{errorMessage}</span>
          <button
            type="button"
            onClick={handleGenerate}
            disabled={isDisabled}
            className="text-xs text-[#7A8298] hover:text-[#E8ECF4] underline disabled:opacity-45"
          >
            Retry
          </button>
        </div>
      )}

      {/* Idle prompt (explicit request only) */}
      {!effectiveDisabledReason && !isLoading && !briefing && !errorMessage && (
        hasVariantsForBriefing ? (
          <p className="text-xs text-[var(--text-muted)] py-1">
            Click <strong className="text-[#E8ECF4]">Generate Briefing</strong> to request an
            advisory narrative summary of the patient&apos;s recorded pathogenic / likely
            pathogenic classifications ({briefingData.variants.length} of{" "}
            {briefingData.total_variant_count} total variants).
          </p>
        ) : (
          <p className="text-sm text-[#7A8298] py-2">
            No recorded pathogenic or likely pathogenic variants available for briefing.
          </p>
        )
      )}
    </div>
  );
}
