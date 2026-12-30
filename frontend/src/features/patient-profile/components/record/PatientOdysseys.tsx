import { useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import { QueryErrorState } from "@/components/ui/QueryErrorState";
import { StateBadge } from "@/components/ui/StateBadge";
import { CreateOdysseyDialog } from "@/features/rare-disease/components/CreateOdysseyDialog";
import type { DiagnosticOdyssey } from "@/features/rare-disease/types";
import apiClient from "@/lib/api-client";
import { formatDate, humanize } from "@/lib/dates";
import type { ClinicalPatient } from "../../types/profile";

/** Diagnostic odysseys: the search for a diagnosis, from referral to resolution. */
export function PatientOdysseys({ patient }: { patient: ClinicalPatient }) {
  const [creating, setCreating] = useState(false);
  const { data, isLoading, isError, refetch, isFetching } = useQuery({
    queryKey: ["rare-disease", "patient", patient.id],
    queryFn: async () => (await apiClient.get<{ data: DiagnosticOdyssey[] }>(`/patients/${patient.id}/odysseys`)).data.data,
  });
  if (isLoading) return <div className="skeleton skeleton-card" role="status" aria-label="Loading odysseys" />;
  if (isError || !data) return <QueryErrorState message="The diagnostic odysseys could not be loaded." onRetry={() => void refetch()} isRetrying={isFetching} />;
  return (
    <div className="stack">
      <div className="toolbar"><span className="section-note">An odyssey records phenotype terms, testing, review and matchmaking for a patient without a diagnosis.</span>
        <button type="button" className="btn btn-primary toolbar-end" onClick={() => setCreating(true)}><Plus size={15} aria-hidden="true" />Start an odyssey</button></div>
      {data.length === 0 ? <p className="empty-state">No diagnostic odyssey has been started for this patient.</p> : (
        <ul className="rows panel panel-flush">
          {data.map((o) => (
            <li key={o.id}><Link className="row" to={`/odysseys/${o.id}`}>
              <span className="row-main"><span className="row-title"><strong>{o.title}</strong></span>
                <span className="row-meta">{[`${o.phenotype_features_count ?? 0} phenotype terms`, `started ${formatDate(o.created_at)}`, o.referral_reason].filter(Boolean).join(", ")}</span></span>
              <StateBadge value={o.status} label={o.status === "mdt_review" ? "Team review" : undefined} />
              <span className="row-meta">{humanize(o.progress_status)}</span>
            </Link></li>
          ))}
        </ul>
      )}
      {creating && <CreateOdysseyDialog open onClose={() => setCreating(false)} patient={patient} />}
    </div>
  );
}
