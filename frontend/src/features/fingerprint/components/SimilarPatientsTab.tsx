import { useEffect, useState } from "react";
import axios from "axios";
import { QueryErrorState } from "@/components/ui/QueryErrorState";
import { cn } from "@/lib/utils";
import { useActiveWeights, useFingerprintPermissions, usePatientFingerprint, useSimilarPatients } from "../hooks/useFingerprint";
import { CONTEXT_LABELS, EQUAL_WEIGHTS, weightsOf } from "../lib/similarity";
import type { DimensionState, DimensionWeights, SearchContext } from "../types";
import { FingerprintBanner } from "./FingerprintBanner";
import { OutcomeSidebar } from "./OutcomeSidebar";
import { PatientOutcomePanel } from "./PatientOutcomePanel";
import { SimilarPatientCard } from "./SimilarPatientCard";
import { WeightControls } from "./WeightControls";

interface SimilarPatientsTabProps { patientId: number; className?: string }

const LIMITS = [5, 10, 25, 50];
const SETTLE_MS = 400;

function countDimensions(raw: boolean[] | DimensionState | undefined): number | null {
  if (!raw) return null;
  return (Array.isArray(raw) ? raw : [raw.genomic, raw.volumetric, raw.clinical]).filter(Boolean).length;
}

/** Every search is audited, so a slider being dragged must not send one per step. */
function useSettled<T>(value: T): T {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), SETTLE_MS);
    return () => clearTimeout(timer);
  }, [value]);
  return settled;
}

export function SimilarPatientsTab({ patientId, className }: SimilarPatientsTabProps) {
  const { canView, canSearch, canEncode } = useFingerprintPermissions();
  const [custom, setCustom] = useState<DimensionWeights | null>(null);
  const [limit, setLimit] = useState(10);
  const [context, setContext] = useState<SearchContext>("point_of_care");
  const weights = useSettled(custom);
  const active = useActiveWeights();
  const fingerprint = usePatientFingerprint(patientId, { enabled: canView });

  const ready = canView && canSearch && fingerprint.isSuccess && fingerprint.data?.has_fingerprint === true;
  const search = useSimilarPatients({ patient_id: patientId, weights: weights ?? undefined, limit, context }, { enabled: ready });

  if (!canView) return <p role="status" className={cn("notice", className)}>Patient fingerprint and similar-record views require fingerprint view permission.</p>;

  const results = search.isSuccess ? search.data.results : [];
  const metaError = search.data?.meta?.error;
  const dimensions = countDimensions(search.data?.meta?.dimensions_available);
  const forbidden = axios.isAxiosError(search.error) && search.error.response?.status === 403;

  return (
    <div className={cn("stack", className)}>
      <p role="note" className="notice notice-info"><span>Scores compare available structured record characteristics (counts and categories). They do not represent clinical equivalence, prognosis, or treatment guidance.</span></p>
      <div className="split">
        <div className="stack">
          {!canSearch && <p role="status" className="notice">Your account does not have permission to search for similar patients.</p>}
          {canSearch && fingerprint.isSuccess && !fingerprint.data?.has_fingerprint && (
            <div data-testid="fingerprint-setup-state" className="empty-state">
              <h2 className="empty-title">No patient fingerprint encoded yet</h2>
              <p className="empty-message">{canEncode ? "Choose Encode to build one from this patient's structured record. The search then runs on its own." : "An authorized clinician must encode this patient's record before a search can run."}</p>
            </div>
          )}
          {ready && (
            <div className="toolbar filter-bar neo-surface">
              <select className="form-input form-select" aria-label="Purpose of the search" value={context} onChange={(e) => setContext(e.target.value as SearchContext)}>{Object.entries(CONTEXT_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select>
              <select className="form-input form-select" aria-label="Number of matches" value={limit} onChange={(e) => setLimit(Number(e.target.value))}>{LIMITS.map((n) => <option key={n} value={n}>Closest {n}</option>)}</select>
              {dimensions !== null && results.length > 0 && <span className="toolbar-end">Compared across {dimensions}/3 dimensions</span>}
            </div>
          )}
          {ready && search.isLoading && <div role="status" className="skeleton" style={{ height: 200 }} aria-label="Searching for similar patients" />}
          {ready && search.isError && <QueryErrorState message={forbidden ? "You do not have permission to search similar patient records." : "Unable to run similar-patient search. Please try again."} onRetry={forbidden ? undefined : () => void search.refetch()} isRetrying={search.isFetching} />}
          {ready && search.isSuccess && results.length === 0 && (
            <div className="empty-state" role="status" data-testid={metaError ? "fingerprint-meta-error-state" : undefined}>
              <h2 className="empty-title">{metaError ? "Fingerprint setup required" : "No similar patient found"}</h2>
              <p className="empty-message">{metaError ?? "No other encoded patient could be compared. Encode more patients on the Similar patients page."}</p>
            </div>
          )}
          {ready && results.length > 0 && <ul className="stack" style={{ gap: 12 }} aria-label="Similar patients">{results.map((r) => <SimilarPatientCard key={r.patient_id} result={r} />)}</ul>}
        </div>
        <div className="stack">
          <FingerprintBanner patientId={patientId} />
          {ready && <WeightControls weights={custom ?? (active.data ? weightsOf(active.data) : EQUAL_WEIGHTS)} onChange={setCustom} />}
          {ready && results.length > 0 && <OutcomeSidebar results={results} />}
          {fingerprint.isSuccess && <PatientOutcomePanel key={patientId} patientId={patientId} />}
        </div>
      </div>
    </div>
  );
}
