import { useId, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { QueryErrorState } from "@/components/ui/QueryErrorState";
import { StateBadge } from "@/components/ui/StateBadge";
import { MmeMatchesPanel } from "@/features/matchmaker/components/MmeMatchesPanel";
import { ReanalysisAlertsPanel } from "@/features/reanalysis/components/ReanalysisAlertsPanel";
import { usePatientLabels } from "@/features/workspace/usePatientLabels";
import { apiErrorMessage } from "@/lib/api-error";
import { formatDate, formatDateTime } from "@/lib/dates";
import { patientLabel } from "@/lib/patientLabel";
import { OdysseyStatusStepper } from "../components/OdysseyStatusStepper";
import { PhenopacketExportButton } from "../components/PhenopacketExportButton";
import { PhenopacketImportDialog } from "../components/PhenopacketImportDialog";
import { PhenotypeCapturePanel } from "../components/PhenotypeCapturePanel";
import { useOdyssey, useTransitionOdyssey } from "../hooks/useRareDisease";
import { ODYSSEY_LABELS, PROGRESS_LABELS, type OdysseyDetail, type OdysseyTransition } from "../types";

function History({ transitions }: { transitions: OdysseyTransition[] }) {
  return (
    <section className="panel">
      <div className="section-head"><h2 className="section-title">History</h2></div>
      <ul className="rows">
        {transitions.map((t) => (
          <li key={t.id} className="row">
            <span className="row-main">
              <span className="row-title">{t.from_status ? `Moved to ${ODYSSEY_LABELS[t.to_status].toLowerCase()}` : "Opened"}</span>
              {t.note && <span>{t.note}</span>}
              <span className="row-meta">{formatDateTime(t.created_at)}{t.actor ? `, ${t.actor.name}` : ""}</span>
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

function StageControl({ detail: { odyssey, allowed_transitions } }: { detail: OdysseyDetail }) {
  const id = useId();
  const transition = useTransitionOdyssey(odyssey.id);
  const [note, setNote] = useState("");
  return (
    <section className="panel stack" aria-label="Stage">
      <OdysseyStatusStepper current={odyssey.status} allowed={allowed_transitions} visited={odyssey.transitions?.map((t) => t.to_status)} isPending={transition.isPending}
        onTransition={(to_status) => transition.mutate({ to_status, note: note.trim() || undefined }, { onSuccess: () => setNote("") })} />
      {allowed_transitions.length > 0 && (
        <div className="form-group max-w-xl">
          <label className="form-label" htmlFor={id}>Note kept with the move (optional)</label>
          <input id={id} className="form-input" maxLength={2000} value={note} onChange={(e) => setNote(e.target.value)} />
        </div>
      )}
      {transition.isError && <p className="form-error" role="alert">{apiErrorMessage(transition.error, "Unable to update odyssey status. Please try again.")}</p>}
    </section>
  );
}

export default function OdysseyDetailPage() {
  const odysseyId = Number(useParams<{ id: string }>().id);
  const { data, isLoading, isError, isFetching, refetch } = useOdyssey(odysseyId);
  const [importing, setImporting] = useState(false);
  const nameOf = usePatientLabels();

  if (isLoading) return <div className="skeleton skeleton-card" role="status" aria-label="Loading odyssey" />;
  if (isError || !data) return <QueryErrorState message="Could not load this odyssey." onRetry={() => void refetch()} isRetrying={isFetching} />;

  const { odyssey } = data;
  const destination = odyssey.patient ? patientLabel(odyssey.patient) : nameOf(odyssey.patient_id);
  return (
    <div className="stack">
      <header className="page-header">
        <div>
          <h1 className="page-title">{odyssey.title}</h1>
          <p className="page-subtitle">
            <Link className="link" to={`/profiles/${odyssey.patient_id}`}>{destination}</Link>
            {odyssey.created_at ? `. Opened ${formatDate(odyssey.created_at)}.` : ""}
          </p>
        </div>
        <div className="page-actions">
          <StateBadge value={odyssey.progress_status === "solved" ? "completed" : odyssey.progress_status} label={PROGRESS_LABELS[odyssey.progress_status]} />
          <button type="button" className="btn btn-ghost" onClick={() => setImporting(true)}>Import Phenopacket</button>
          <PhenopacketExportButton odysseyId={odysseyId} />
        </div>
      </header>
      {odyssey.referral_reason && <div className="neo-well referral"><span className="row-meta">Referral reason</span><p className="prose">{odyssey.referral_reason}</p></div>}
      <StageControl detail={data} />
      <div className="split">
        <div className="stack">
          <PhenotypeCapturePanel odysseyId={odysseyId} />
          <section className="panel">
            <div className="section-head">
              <h2 className="section-title">Similar cases elsewhere</h2>
              <span className="section-note">Matchmaker Exchange. Needs the patient's opt-in.</span>
            </div>
            <MmeMatchesPanel odysseyId={odysseyId} />
          </section>
        </div>
        <aside className="stack">
          <section>
            <div className="section-head"><h2 className="section-title">Reanalysis alerts</h2></div>
            <ReanalysisAlertsPanel patientId={odyssey.patient_id} />
          </section>
          {Boolean(odyssey.transitions?.length) && <History transitions={odyssey.transitions!} />}
        </aside>
      </div>
      <PhenopacketImportDialog key={odyssey.patient_id} odysseyId={odysseyId} destination={destination} open={importing} onClose={() => setImporting(false)} />
    </div>
  );
}
