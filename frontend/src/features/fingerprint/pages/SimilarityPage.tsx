import { useState } from "react";
import { useSearchParams } from "react-router-dom";
import { QueryErrorState } from "@/components/ui/QueryErrorState";
import { PatientSelect } from "@/features/imaging/components/PatientSelect";
import { PatientsLikeThis } from "@/features/patient-profile/components/PatientsLikeThis";
import { EncodeBatchDialog } from "../components/EncodeBatchDialog";
import { SimilarPatientsTab } from "../components/SimilarPatientsTab";
import { useFingerprintPermissions, useFingerprintStats } from "../hooks/useFingerprint";

type Method = "fingerprint" | "embedding";

function Coverage() {
  const { data, isLoading, isError, isFetching, refetch } = useFingerprintStats();
  if (isLoading) return <div role="status" className="skeleton" style={{ height: 66 }} aria-label="Loading coverage" />;
  if (isError || !data) return <QueryErrorState compact message="Unable to load the coverage." onRetry={() => refetch()} isRetrying={isFetching} />;
  const items = [
    { label: "Patients encoded", value: data.total_fingerprinted },
    { label: "With genomic data", value: data.genomic_coverage },
    { label: "With volumetric data", value: data.volumetric_coverage },
    { label: "With clinical data", value: data.clinical_coverage },
    { label: "With all three", value: data.full_coverage },
    { label: "Outcomes assessed", value: data.outcomes_annotated },
  ];
  return <div className="figures" role="group" aria-label="Coverage">{items.map((i) => <div key={i.label} className="figure"><span className="figure-value">{i.value}</span><span className="figure-label">{i.label}</span></div>)}</div>;
}

/** Finds patients whose records resemble a chosen one, and what became of them. */
export function SimilarityPage() {
  const [params, setParams] = useSearchParams();
  const { canView, canEncodeMany } = useFingerprintPermissions();
  const [encoding, setEncoding] = useState(false);
  const patient = Number(params.get("patient")) || null;
  const method: Method = params.get("method") === "embedding" ? "embedding" : "fingerprint";
  const go = (id: number | null, next: Method) => setParams({ ...(id ? { patient: String(id) } : {}), ...(next === "embedding" ? { method: next } : {}) });

  return (
    <div className="stack">
      <header className="page-header" style={{ marginBottom: 0 }}>
        <div>
          <h1 className="page-title">Similar patients</h1>
          <p className="page-subtitle">Choose a patient to find others with a similar record, and see what was decided and how it went.</p>
        </div>
        {canView && <div className="page-actions"><button type="button" className="btn btn-secondary" disabled={!canEncodeMany} title={canEncodeMany ? undefined : "Your account cannot encode several patients at once."} onClick={() => setEncoding(true)}>Encode patients</button></div>}
      </header>
      {canView && <Coverage />}
      <div className="toolbar filter-bar neo-surface">
        <PatientSelect label="Patient" empty="Choose a patient" value={patient} onChange={(id) => go(id, method)} />
        {patient && (
          <div className="segmented" role="group" aria-label="Method">
            <button type="button" aria-pressed={method === "fingerprint"} onClick={() => go(patient, "fingerprint")}>Structured record</button>
            <button type="button" aria-pressed={method === "embedding"} onClick={() => go(patient, "embedding")}>AI summary</button>
          </div>
        )}
      </div>
      {!patient && <div className="empty-state"><h2 className="empty-title">No patient chosen</h2><p className="empty-message">Matches come only from encoded patients. Encode the workspace first if the figures above are low.</p></div>}
      {patient && method === "fingerprint" && <SimilarPatientsTab key={patient} patientId={patient} />}
      {patient && method === "embedding" && <PatientsLikeThis key={patient} patientId={patient} />}
      {encoding && <EncodeBatchDialog onClose={() => setEncoding(false)} />}
    </div>
  );
}
