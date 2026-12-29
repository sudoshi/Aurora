import { useState, useCallback } from "react";
import axios from "axios";
import { Loader2, Search, Info, SlidersHorizontal } from "lucide-react";
import { cn } from "@/lib/utils";
import { QueryErrorState } from "@/components/ui/QueryErrorState";
import {
  useFingerprintPermissions,
  usePatientFingerprint,
  useSimilarPatients,
} from "../hooks/useFingerprint";
import type { DimensionState, DimensionWeights } from "../types";
import { FingerprintBanner } from "./FingerprintBanner";
import { WeightControls } from "./WeightControls";
import { SimilarPatientCard } from "./SimilarPatientCard";
import { OutcomeSidebar } from "./OutcomeSidebar";

interface SimilarPatientsTabProps {
  patientId: number;
  className?: string;
}

const DEFAULT_WEIGHTS: DimensionWeights = {
  genomic: 0.34,
  volumetric: 0.33,
  clinical: 0.33,
};

function countAvailableDimensions(
  raw: boolean[] | DimensionState | undefined,
): number | null {
  if (!raw) return null;
  if (Array.isArray(raw)) {
    return raw.filter(Boolean).length;
  }
  return [raw.genomic, raw.volumetric, raw.clinical].filter(Boolean).length;
}

export function SimilarPatientsTab({ patientId, className }: SimilarPatientsTabProps) {
  const { canView, canSearch, canEncode } = useFingerprintPermissions();

  const [weights, setWeights] = useState<DimensionWeights>(DEFAULT_WEIGHTS);

  const {
    data: fingerprint,
    isLoading: loadingFingerprint,
    isSuccess: fingerprintLoaded,
  } = usePatientFingerprint(patientId, { enabled: canView });

  const fingerprintMissing =
    fingerprintLoaded && fingerprint !== undefined && !fingerprint.has_fingerprint;
  // Require a successful fingerprint load with has_fingerprint=true before running POST /fingerprint/search.
  const searchEnabled =
    canView &&
    canSearch &&
    fingerprintLoaded &&
    fingerprint?.has_fingerprint === true;

  const {
    data,
    isLoading: loadingSearch,
    isError: searchError,
    error: searchErrObj,
    isFetching: fetchingSearch,
    refetch: refetchSearch,
  } = useSimilarPatients(
    {
      patient_id: patientId,
      weights,
      limit: 10,
      context: "point_of_care",
    },
    { enabled: searchEnabled },
  );

  const handleWeightsChange = useCallback((w: DimensionWeights) => {
    setWeights(w);
  }, []);

  if (!canView) {
    return (
      <div
        role="status"
        className={cn(
          "rounded-xl border border-[#1C1C48] bg-[#10102A] p-4 text-xs text-[var(--text-muted)]",
          className,
        )}
      >
        Patient fingerprint and similar-record views require fingerprint view permission.
      </div>
    );
  }

  const results = data?.results ?? [];
  const metaError = data?.meta?.error ?? null;
  const matchedDimCount = countAvailableDimensions(data?.meta?.dimensions_available);
  const isSearchForbidden =
    axios.isAxiosError(searchErrObj) && searchErrObj.response?.status === 403;

  return (
    <div className={cn("space-y-4", className)}>
      {/* Explicit Research-Use & record-characteristics scope notice */}
      <div
        role="note"
        className="flex items-start gap-2.5 rounded-lg border border-[#1C1C48] bg-[#10102A] px-4 py-3 text-xs text-[#B4BAC8]"
      >
        <Info size={14} className="mt-0.5 shrink-0 text-[#60A5FA]" aria-hidden="true" />
        <p>
          <strong className="text-[#E8ECF4]">Record-characteristics similarity only:</strong>{" "}
          Scores reflect available structured record characteristics (counts and categories) and do not represent clinical equivalence, prognosis, or treatment guidance.
        </p>
      </div>

      {/* Fingerprint status banner */}
      <FingerprintBanner patientId={patientId} />

      {/* Weight controls (only when user can search and patient fingerprint loaded successfully) */}
      {searchEnabled && (
        <WeightControls weights={weights} onChange={handleWeightsChange} />
      )}

      {/* Unauthorized search notice */}
      {!canSearch && (
        <div
          role="status"
          className="rounded-xl border border-[#1C1C48] bg-[#10102A] p-4 text-xs text-[var(--text-muted)]"
        >
          Similar-patient search is hidden because your account does not have fingerprint search permission.
        </div>
      )}

      {/* Setup state when patient has no usable fingerprint */}
      {canSearch && !loadingFingerprint && fingerprintMissing && (
        <div
          data-testid="fingerprint-setup-state"
          className="flex flex-col items-center justify-center rounded-xl border border-dashed border-[#2A2A60] bg-[#10102A] px-6 py-12 text-center"
        >
          <SlidersHorizontal size={24} className="text-[var(--text-muted)] mb-2" aria-hidden="true" />
          <p className="text-sm font-medium text-[#E8ECF4]">
            No patient fingerprint encoded yet
          </p>
          <p className="text-xs text-[var(--text-muted)] mt-1 max-w-md">
            {canEncode
              ? "Click Encode above to build a fingerprint from this patient's existing structured records before searching for similar records."
              : "An authorized clinician or administrator must encode this patient's structured records before similar-record search can run."}
          </p>
        </div>
      )}

      {/* Search loading */}
      {searchEnabled && loadingSearch && (
        <div className="flex items-center justify-center h-48">
          <div className="flex items-center gap-2 text-[var(--text-muted)]">
            <Loader2 size={16} className="animate-spin" aria-hidden="true" />
            <span className="text-sm">Searching similar patient records...</span>
          </div>
        </div>
      )}

      {/* Search error */}
      {searchEnabled && !loadingSearch && searchError && (
        <QueryErrorState
          message={
            isSearchForbidden
              ? "You do not have permission to search similar patient records."
              : "Unable to run similar-patient search. Please try again."
          }
          onRetry={isSearchForbidden ? undefined : () => void refetchSearch()}
          isRetrying={fetchingSearch}
        />
      )}

      {/* 200 OK with results=[] and meta.error (e.g. missing/unusable fingerprint) */}
      {searchEnabled && !loadingSearch && !searchError && results.length === 0 && metaError && (
        <div
          role="status"
          data-testid="fingerprint-meta-error-state"
          className="flex flex-col items-center justify-center rounded-xl border border-dashed border-amber-500/30 bg-amber-500/10 px-6 py-12 text-center"
        >
          <SlidersHorizontal size={24} className="text-amber-300 mb-2" aria-hidden="true" />
          <p className="text-sm font-medium text-amber-200">
            Fingerprint setup required
          </p>
          <p className="text-xs text-amber-100/80 mt-1 max-w-md">
            {metaError}
          </p>
        </div>
      )}

      {/* Standard empty state (encoded fingerprint, 0 matches, no meta.error) */}
      {searchEnabled && !loadingSearch && !searchError && results.length === 0 && !metaError && (
        <div className="flex flex-col items-center justify-center h-48 rounded-xl border border-dashed border-[#1C1C48] bg-[#10102A] px-6 text-center">
          <Search size={24} className="text-[var(--text-muted)] mb-2" aria-hidden="true" />
          <p className="text-sm text-[#E8ECF4]">No similar patient records found</p>
          <p className="text-xs text-[var(--text-muted)] mt-1">
            No other encoded patient records matched the selected structured dimensions and weights.
          </p>
        </div>
      )}

      {/* Results */}
      {searchEnabled && !loadingSearch && !searchError && results.length > 0 && (
        <div className="flex flex-col lg:flex-row gap-4">
          {/* Left column: result cards */}
          <div className="flex-[7] min-w-0 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-[#E8ECF4]">
                Similar Patient Records ({results.length})
              </h3>
              {matchedDimCount !== null && (
                <span className="text-[10px] text-[var(--text-muted)]">
                  Compared across {matchedDimCount}/3 dimensions
                </span>
              )}
            </div>
            {results.map((result) => (
              <SimilarPatientCard key={result.patient_id} result={result} />
            ))}
          </div>

          {/* Right column: outcome sidebar */}
          <div className="flex-[3] min-w-0">
            <OutcomeSidebar results={results} />
          </div>
        </div>
      )}
    </div>
  );
}
