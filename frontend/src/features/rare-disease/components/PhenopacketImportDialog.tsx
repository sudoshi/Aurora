import { useId, useState } from "react";
import { Modal } from "@/components/ui/Modal";
import { apiErrorMessage } from "@/lib/api-error";
import { useImportPhenopacket } from "../hooks/useRareDisease";
import { validatePhenopacket } from "../types/phenopacketSchema";

interface PhenopacketImportDialogProps {
  odysseyId: number;
  open: boolean;
  onClose: () => void;
}

export function PhenopacketImportDialog({ open, ...props }: PhenopacketImportDialogProps) {
  return open ? <ImportForm {...props} /> : null;
}

function ImportForm({ odysseyId, onClose }: Omit<PhenopacketImportDialogProps, "open">) {
  const id = useId();
  const [raw, setRaw] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const importing = useImportPhenopacket(odysseyId);

  const submit = () => {
    setProblem(null);
    importing.reset();
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      setProblem("Invalid JSON. Check that the whole file was pasted.");
      return;
    }
    const check = validatePhenopacket(parsed);
    if (!check.success || !check.data) {
      setProblem(check.error ?? "This is not a valid phenopacket.");
      return;
    }
    importing.mutate(check.data as Record<string, unknown>);
  };
  const error = problem ?? (importing.isError ? apiErrorMessage(importing.error, "The phenopacket was not imported. Try again.") : null);

  return (
    <Modal open onClose={onClose} title="Import Phenopacket" size="lg" footer={
      <>
        <button type="button" className="btn btn-ghost" onClick={onClose}>{importing.isSuccess ? "Done" : "Cancel"}</button>
        <button type="button" className="btn btn-primary" disabled={raw.trim() === "" || importing.isPending} onClick={submit}>{importing.isPending ? "Importing" : "Import"}</button>
      </>
    }>
      <div className="stack">
        <p className="row-meta">Adds the phenotypes of a GA4GH Phenopacket (version 2) to this odyssey. Terms already recorded are skipped.</p>
        <div className="form-group">
          <label className="form-label" htmlFor={`${id}-file`}>Choose a file</label>
          <input id={`${id}-file`} type="file" accept=".json,application/json" className="form-input" onChange={(e) => { const file = e.target.files?.[0]; if (file) void file.text().then(setRaw); }} />
        </div>
        <div className="form-group">
          <label className="form-label" htmlFor={`${id}-json`}>Phenopacket JSON</label>
          <textarea id={`${id}-json`} className="form-input form-textarea mono" rows={10} value={raw} onChange={(e) => setRaw(e.target.value)} />
        </div>
        {error && <p className="form-error" role="alert">{error}</p>}
        {importing.isSuccess && <p role="status">Imported {importing.data.imported}, skipped {importing.data.skipped}.</p>}
      </div>
    </Modal>
  );
}
