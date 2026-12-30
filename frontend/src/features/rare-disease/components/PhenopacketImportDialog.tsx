import { useId, useRef, useState } from "react";
import { Modal } from "@/components/ui/Modal";
import { ScrollableBody } from "@/components/ui/ScrollableBody";
import { apiErrorMessage } from "@/lib/api-error";
import { useImportPhenopacket } from "../hooks/useRareDisease";
import { validatePhenopacket } from "../types/phenopacketSchema";

interface PhenopacketImportDialogProps {
  odysseyId: number;
  destination: string;
  open: boolean;
  onClose: () => void;
}

export function PhenopacketImportDialog({ open, ...props }: PhenopacketImportDialogProps) {
  return open ? <ImportForm key={props.odysseyId} {...props} /> : null;
}

function ImportForm({ odysseyId, destination, onClose }: Omit<PhenopacketImportDialogProps, "open">) {
  const id = useId();
  const [raw, setRaw] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const revision = useRef(0);
  const [reading, setReading] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const importing = useImportPhenopacket(odysseyId);

  // Clear the previous payload immediately. A slow file read cannot replace
  // a newer file or a manual edit after the user has inspected it.
  const changeSource = (text: string) => {
    revision.current++;
    setReading(false);
    setRaw(text);
    setProblem(null);
    importing.reset();
  };
  const read = async (file?: File) => {
    changeSource("");
    if (!file) return;
    const version = revision.current;
    setReading(true);
    try {
      const text = await file.text();
      if (version !== revision.current) return;
      setRaw(text);
      if (!text.trim()) setProblem("The selected file is empty.");
    } catch {
      if (version === revision.current) setProblem("Unable to read this file. Choose another file or paste its JSON.");
    } finally {
      if (version === revision.current) setReading(false);
    }
  };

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
        <ScrollableBody className="dialog-patient" id={`${id}-destination`}>
          <strong>{destination}</strong>
          <span className="row-meta">Odyssey {odysseyId} · Verify the file belongs to this patient.</span>
        </ScrollableBody>
        <button type="button" className="btn btn-ghost" onClick={onClose}>{importing.isSuccess ? "Done" : "Cancel"}</button>
        <button type="button" className="btn btn-primary" aria-describedby={`${id}-destination`}
          disabled={reading || !raw.trim() || importing.isPending || importing.isSuccess} onClick={submit}>{importing.isPending ? "Importing" : "Import"}</button>
      </>
    }>
      <div className="stack">
        <p className="row-meta">Adds the phenotypes of a GA4GH Phenopacket (version 2) to this odyssey. Terms already recorded are skipped.</p>
        <div className="form-group">
          <label className="form-label" htmlFor={`${id}-file`}>Choose a file</label>
          <input ref={input} id={`${id}-file`} type="file" accept=".json,application/json" className="form-input"
            disabled={importing.isPending} onChange={(e) => void read(e.target.files?.[0])} />
          {reading && <span role="status" className="row-meta">Reading file…</span>}
        </div>
        <div className="form-group">
          <label className="form-label" htmlFor={`${id}-json`}>Phenopacket JSON</label>
          <textarea id={`${id}-json`} className="form-input form-textarea mono" rows={10} value={raw}
            disabled={importing.isPending} onChange={(e) => {
              if (input.current) input.current.value = "";
              changeSource(e.target.value);
            }} />
        </div>
        {error && <p className="form-error" role="alert">{error}</p>}
        {importing.isSuccess && <p role="status">Imported {importing.data.imported}, skipped {importing.data.skipped}.</p>}
      </div>
    </Modal>
  );
}
