import axios from "axios";
import { Loader2, RefreshCw, Dna, Box, Hospital, AlertCircle } from "lucide-react";
import { cn } from "@/lib/utils";
import { QueryErrorState } from "@/components/ui/QueryErrorState";
import {
  useFingerprintPermissions,
  usePatientFingerprint,
  useEncodePatient,
} from "../hooks/useFingerprint";

interface FingerprintBannerProps {
  patientId: number;
  className?: string;
}

const DIMENSION_ICONS: Record<string, { icon: typeof Dna; color: string }> = {
  genomic: { icon: Dna, color: "#A78BFA" },
  volumetric: { icon: Box, color: "#60A5FA" },
  clinical: { icon: Hospital, color: "#34D399" },
};

interface DimensionIndicatorProps {
  dimension: "genomic" | "volumetric" | "clinical";
  label: string;
  available: boolean;
  confidence: number | null;
  encodedAt: string | null;
}

function clampConfidence(value: number | null | undefined): number | null {
  if (typeof value !== "number" || !Number.isFinite(value)) return null;
  return Math.min(1, Math.max(0, value));
}

function DimensionIndicator({
  dimension,
  label,
  available,
  confidence,
  encodedAt,
}: DimensionIndicatorProps) {
  const safeConfidence = clampConfidence(confidence);
  const freshness = encodedAt ? getFreshness(encodedAt) : null;
  const { icon: Icon, color } = DIMENSION_ICONS[dimension];

  return (
    <div
      className={cn(
        "flex items-center gap-2 rounded-lg px-3 py-2 border",
        available
          ? "bg-[#0A0A18] border-[#1C1C48]"
          : "bg-[#0A0A18]/50 border-[#1C1C48]/50 opacity-60",
      )}
    >
      <Icon size={16} aria-hidden="true" style={{ color: available ? color : "#8E97AE" }} />
      <div className="min-w-0">
        <div className="text-xs font-medium text-[#E8ECF4]">{label}</div>
        {available ? (
          <div className="text-[10px] text-[var(--text-muted)]">
            {safeConfidence !== null
              ? `${Math.round(safeConfidence * 100)}% coverage`
              : "Available"}
            {freshness && ` · ${freshness}`}
          </div>
        ) : (
          <div className="text-[10px] text-[var(--text-muted)]">No data</div>
        )}
      </div>
      {available && (
        <div
          aria-hidden="true"
          className="ml-auto w-2 h-2 rounded-full"
          style={{
            backgroundColor:
              safeConfidence !== null && safeConfidence >= 0.7
                ? "#22C55E"
                : safeConfidence !== null && safeConfidence >= 0.4
                  ? "#EAB308"
                  : "#F97316",
          }}
        />
      )}
    </div>
  );
}

function getFreshness(encodedAt: string): string | null {
  const ts = new Date(encodedAt).getTime();
  if (Number.isNaN(ts)) return null;
  const diff = Math.max(0, Date.now() - ts);
  const hours = Math.floor(diff / 3600000);
  if (hours < 1) return "Just now";
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d ago`;
  return `${Math.floor(days / 7)}w ago`;
}

function formatEncodeError(error: unknown): string {
  if (axios.isAxiosError(error)) {
    const status = error.response?.status;
    const serverMsg = (error.response?.data as { message?: string } | undefined)?.message;
    const cleanServerMsg =
      typeof serverMsg === "string" && serverMsg.trim().length > 0
        ? serverMsg.trim()
        : null;

    if (status === 422) {
      return (
        cleanServerMsg ??
        "Cannot encode fingerprint: patient does not have usable structured clinical, genomic, or imaging inputs."
      );
    }
    if (status === 503) {
      return (
        cleanServerMsg ??
        "Fingerprint encoder is temporarily unavailable. Please try again later."
      );
    }
    if (status === 403) {
      return "You do not have permission to encode patient fingerprints.";
    }
  }
  return "Unable to encode fingerprint. Please try again.";
}

export function FingerprintBanner({ patientId, className }: FingerprintBannerProps) {
  const { canView, canEncode } = useFingerprintPermissions();

  const {
    data: fingerprint,
    isLoading,
    isError,
    isFetching,
    refetch,
  } = usePatientFingerprint(patientId, { enabled: canView });
  const encodeMutation = useEncodePatient();

  if (!canView) {
    return null;
  }

  const handleEncode = () => {
    if (!canEncode || encodeMutation.isPending) return;
    encodeMutation.mutate(patientId);
  };

  if (isLoading) {
    return (
      <div className={cn("rounded-xl border border-[#1C1C48] bg-[#10102A] p-4", className)}>
        <div className="flex items-center gap-2 text-[var(--text-muted)]">
          <Loader2 size={14} className="animate-spin" aria-hidden="true" />
          <span className="text-sm">Loading fingerprint status...</span>
        </div>
      </div>
    );
  }

  if (isError) {
    return (
      <div className={className}>
        <QueryErrorState
          message="Unable to load patient fingerprint status."
          onRetry={() => void refetch()}
          isRetrying={isFetching}
        />
      </div>
    );
  }

  const hasFingerprint = fingerprint?.has_fingerprint ?? false;
  const dimensions = fingerprint?.dimensions ?? {
    genomic: false,
    volumetric: false,
    clinical: false,
  };
  const dimensionCount =
    fingerprint?.dimension_count ??
    [dimensions.genomic, dimensions.volumetric, dimensions.clinical].filter(Boolean).length;
  const encoderVersion = fingerprint?.encoder_version ?? null;
  const isStructuredV2 = encoderVersion === "structured-v2";

  return (
    <div className={cn("rounded-xl border border-[#1C1C48] bg-[#10102A] p-4", className)}>
      <div className="flex items-start justify-between gap-4 mb-3 flex-wrap">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-sm font-semibold text-[#E8ECF4]">
              Patient Record Fingerprint
            </h3>
            {hasFingerprint && encoderVersion && (
              <span
                data-testid="fingerprint-encoder-version"
                className="inline-flex items-center rounded-full border border-[#60A5FA]/30 bg-[#60A5FA]/10 px-2 py-0.5 text-[10px] font-medium text-[#60A5FA]"
              >
                {isStructuredV2
                  ? "Structured record features (structured-v2)"
                  : `Encoder: ${encoderVersion}`}
              </span>
            )}
          </div>
          <p className="text-xs text-[var(--text-muted)]">
            {hasFingerprint
              ? `${dimensionCount}/3 record dimensions encoded${
                  isStructuredV2 ? " · counts and categories from existing structured records only" : ""
                }`
              : "No usable fingerprint encoded yet"}
          </p>
        </div>

        {canEncode && (
          <button
            type="button"
            onClick={handleEncode}
            disabled={encodeMutation.isPending}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors",
              "bg-[#2DD4BF]/10 text-[#2DD4BF] border border-[#2DD4BF]/20",
              "hover:bg-[#2DD4BF]/20 disabled:opacity-50 disabled:cursor-not-allowed",
            )}
          >
            {encodeMutation.isPending ? (
              <Loader2 size={12} className="animate-spin" aria-hidden="true" />
            ) : (
              <RefreshCw size={12} aria-hidden="true" />
            )}
            {encodeMutation.isPending
              ? "Encoding..."
              : hasFingerprint
                ? "Re-encode"
                : "Encode"}
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
        <DimensionIndicator
          dimension="genomic"
          label="Genomic"
          available={dimensions.genomic}
          confidence={fingerprint?.confidence?.genomic ?? null}
          encodedAt={fingerprint?.encoded_at?.genomic ?? null}
        />
        <DimensionIndicator
          dimension="volumetric"
          label="Volumetric"
          available={dimensions.volumetric}
          confidence={fingerprint?.confidence?.volumetric ?? null}
          encodedAt={fingerprint?.encoded_at?.volumetric ?? null}
        />
        <DimensionIndicator
          dimension="clinical"
          label="Clinical"
          available={dimensions.clinical}
          confidence={fingerprint?.confidence?.clinical ?? null}
          encodedAt={fingerprint?.encoded_at?.clinical ?? null}
        />
      </div>

      {encodeMutation.isError && (
        <div
          role="alert"
          className="mt-3 flex items-start gap-2 rounded-md border border-[#F0607A]/30 bg-[#F0607A]/10 px-3 py-2 text-xs text-[#F0607A]"
        >
          <AlertCircle size={13} className="mt-0.5 shrink-0" aria-hidden="true" />
          <span>{formatEncodeError(encodeMutation.error)}</span>
        </div>
      )}
    </div>
  );
}
