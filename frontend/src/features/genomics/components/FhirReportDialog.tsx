import { useState } from "react";
import { Download } from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { QueryErrorState } from "@/components/ui/QueryErrorState";
import { formatDateTime } from "@/lib/dates";
import { useFhirReport } from "../hooks/useGenomics";
import type { FhirReport } from "../types";
import { downloadJson } from "../utils/downloadJson";

interface DiagnosticReport {
  issued?: string;
  status?: string;
  conclusion?: string;
  result?: { display?: string; reference?: string }[];
}

function reportOf({ bundle }: FhirReport): DiagnosticReport {
  return (bundle.entry?.find((e) => e.resource.resourceType === "DiagnosticReport")?.resource ?? {}) as DiagnosticReport;
}

/** The patient's variants as an HL7 FHIR Genomics Reporting bundle, to read or to send on. */
export function FhirReportDialog({ patientId, onClose }: { patientId: number; onClose: () => void }) {
  const { data, isError, isFetching, refetch } = useFhirReport(patientId, true);
  const [asJson, setAsJson] = useState(false);
  const report = data ? reportOf(data) : null;

  return (
    <Modal open onClose={onClose} size="lg" title="FHIR genomics report" footer={
      <>
        <button type="button" className="btn btn-ghost" disabled={!data} aria-pressed={asJson} onClick={() => setAsJson((v) => !v)}>{asJson ? "Show summary" : "Show JSON"}</button>
        <button type="button" className="btn btn-primary" disabled={!data} onClick={() => data && downloadJson(data.bundle, `aurora-genomics-report-${patientId}.json`)}>
          <Download size={15} aria-hidden="true" /> Download bundle
        </button>
      </>
    }>
      {isError ? <QueryErrorState compact message="The report could not be built." onRetry={() => void refetch()} isRetrying={isFetching} />
        : !data || !report ? <div className="skeleton skeleton-card" role="status" aria-label="Building the report" />
        : asJson ? <pre className="code-block-body" tabIndex={0}>{JSON.stringify(data.bundle, null, 2)}</pre>
        : (
          <div className="stack">
            <dl className="definition">
              <dt>Issued</dt><dd>{formatDateTime(report.issued)}</dd>
              <dt>Status</dt><dd>{report.status ?? "Not stated"}</dd>
              {data.meta.standard && <><dt>Standard</dt><dd>{data.meta.standard}</dd></>}
              {data.meta.implementation_guide && <><dt>Guide</dt><dd>{data.meta.implementation_guide}</dd></>}
              <dt>Resources</dt><dd>{data.bundle.entry?.length ?? 0}</dd>
            </dl>
            {report.conclusion && <p>{report.conclusion}</p>}
            {report.result?.length ? (
              <section>
                <h4 className="subhead">Reported variants</h4>
                <ul className="rows">{report.result.map((r) => <li key={r.reference} className="row">{r.display ?? r.reference}</li>)}</ul>
              </section>
            ) : <p className="row-meta">The report holds no variant.</p>}
          </div>
        )}
    </Modal>
  );
}
