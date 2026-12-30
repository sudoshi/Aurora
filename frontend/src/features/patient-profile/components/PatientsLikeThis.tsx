import axios from "axios";
import { Link } from "react-router-dom";
import { Badge } from "@/components/ui/Badge";
import { QueryErrorState } from "@/components/ui/QueryErrorState";
import { useRoster } from "@/features/workspace/api";
import { apiErrorMessage } from "@/lib/api-error";
import type { SimilarPatient } from "../api/similarityApi";
import { useEmbedPatient, useSimilarPatients } from "../hooks/useSimilarity";

function Match({ patient, name }: { patient: SimilarPatient; name: string }) {
  const lists = [["Shared conditions", patient.shared_conditions], ["Shared medications", patient.shared_medications], ["Differences", patient.key_differences]] as const;
  return (
    <li className="panel">
      <div className="match-head">
        <Link className="roster-name" to={`/profiles/${patient.patient_id}`}>{name}</Link>
        <div><span className="match-score">{Math.round(patient.score * 100)}%</span><span className="row-meta">Summary match</span></div>
      </div>
      <dl className="definition" style={{ marginTop: 8 }}>
        {lists.filter(([, items]) => items.length > 0).map(([label, items]) => [<dt key={`${label}t`}>{label}</dt>, <dd key={label}>{items.join(", ")}</dd>])}
        {patient.outcome_summary && <><dt>Outcome</dt><dd>{patient.outcome_summary}</dd></>}
      </dl>
    </li>
  );
}

/** Matches by an AI embedding of the whole record, next to the structured fingerprint. */
export function PatientsLikeThis({ patientId }: { patientId: number }) {
  const { data, isLoading, isError, error, refetch, isFetching } = useSimilarPatients(patientId);
  const embed = useEmbedPatient();
  const { data: roster } = useRoster();
  const missing = axios.isAxiosError(error) && error.response?.status === 404;
  const nameOf = (id: number) => { const p = roster?.find((r) => r.id === id); return p ? `${p.last_name}, ${p.first_name}` : `Patient ${id}`; };

  return (
    <section className="stack" style={{ gap: 12 }} aria-labelledby="like-this-title">
      <div className="section-head" style={{ marginBottom: 0 }}>
        <h2 className="section-title" id="like-this-title">Matches by AI summary</h2>
        <Badge variant="accent">AI service</Badge>
        <button type="button" className="btn btn-secondary btn-sm" disabled={embed.isPending} onClick={() => embed.mutate(patientId)}>{embed.isPending ? "Preparing" : data ? "Prepare again" : "Prepare this patient"}</button>
      </div>
      <p className="section-note">Compares an AI embedding of each record. A match is not clinical equivalence and needs review.</p>
      {embed.isError && <p role="alert" className="notice notice-warning">{apiErrorMessage(embed.error, "The AI service could not prepare this patient. Please try again later.")}</p>}
      {isLoading && <div role="status" className="skeleton skeleton-card" aria-label="Searching" />}
      {isError && (missing
        ? <div className="empty-state"><h3 className="empty-title">This patient is not prepared yet</h3><p className="empty-message">Choose Prepare this patient to let the AI service read the record. Only prepared patients can be compared.</p></div>
        : <QueryErrorState message="Unable to search by AI summary. The AI service may be unavailable." onRetry={() => refetch()} isRetrying={isFetching} />)}
      {data?.results.length === 0 && <div className="empty-state"><h3 className="empty-title">No match yet</h3><p className="empty-message">No other prepared patient could be compared.</p></div>}
      {data && data.results.length > 0 && <ul className="stack" style={{ gap: 12 }}>{data.results.map((p) => <Match key={p.patient_id} patient={p} name={nameOf(p.patient_id)} />)}</ul>}
    </section>
  );
}
