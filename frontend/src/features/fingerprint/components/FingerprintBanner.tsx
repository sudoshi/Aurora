import axios from "axios";
import { QueryErrorState } from "@/components/ui/QueryErrorState";
import { apiErrorMessage } from "@/lib/api-error";
import { formatDateTime } from "@/lib/dates";
import { useEncodePatient, useFingerprintPermissions, usePatientFingerprint } from "../hooks/useFingerprint";
import { DIMENSIONS, percent } from "../lib/similarity";

function encodeError(error: unknown): string {
  if (axios.isAxiosError(error)) {
    const status = error.response?.status;
    const body: unknown = error.response?.data;
    const message = body && typeof body === "object" && "message" in body && typeof body.message === "string" ? body.message.trim() : "";
    // A 503 from the encoder says plainly what is wrong, unlike other server errors.
    if (status === 503) return message || "The fingerprint encoder is unavailable. Please try again later.";
    if (status === 403) return "You do not have permission to encode patient fingerprints.";
  }
  return apiErrorMessage(error, "Unable to encode the fingerprint. Please try again.");
}

/** What of this record is encoded for comparison, and the action to encode it. */
export function FingerprintBanner({ patientId }: { patientId: number }) {
  const { canView, canEncode } = useFingerprintPermissions();
  const { data, isLoading, isError, isFetching, refetch } = usePatientFingerprint(patientId, { enabled: canView });
  const encode = useEncodePatient();

  if (!canView) return null;
  if (isLoading) return <div role="status" className="skeleton skeleton-card" aria-label="Loading fingerprint status" />;
  if (isError) return <QueryErrorState message="Unable to load patient fingerprint status." onRetry={() => void refetch()} isRetrying={isFetching} />;

  const encoded = data?.has_fingerprint ?? false;
  const version = data?.encoder_version;
  return (
    <section className="panel" aria-labelledby="fingerprint-title">
      <div className="section-head">
        <h2 className="section-title" id="fingerprint-title">Record fingerprint</h2>
        {canEncode && <button type="button" className={`btn btn-sm ${encoded ? "btn-secondary" : "btn-primary"}`} disabled={encode.isPending} onClick={() => encode.mutate(patientId)}>{encode.isPending ? "Encoding" : encoded ? "Re-encode" : "Encode"}</button>}
      </div>
      {encoded && version && <p className="section-note" data-testid="fingerprint-encoder-version" style={{ marginBottom: 8 }}>{version === "structured-v3" ? "Structured record features (structured-v3)" : `Encoder: ${version}`}</p>}
      <dl className="definition">
        {DIMENSIONS.map(({ key, label, source }) => {
          const available = data?.dimensions[key] ?? false;
          const encodedAt = data?.encoded_at?.[key];
          const coverage = percent(data?.confidence?.[key]);
          return [
            <dt key={`${key}t`}>{label}</dt>,
            <dd key={key}>{available ? <>{coverage ? `${coverage} coverage` : "Encoded"}{encodedAt && <span className="row-meta">{formatDateTime(encodedAt)}</span>}</> : <span className="row-meta">{encoded ? "Nothing to encode in" : "Not encoded:"} {source}</span>}</dd>,
          ];
        })}
      </dl>
      {encode.isError && <p role="alert" className="notice notice-critical" style={{ marginTop: 10 }}>{encodeError(encode.error)}</p>}
    </section>
  );
}
