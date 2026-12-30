import { useState } from "react";
import { Modal } from "@/components/ui/Modal";
import { plural } from "@/features/imaging/lib/labels";
import { useRoster } from "@/features/workspace/api";
import { apiErrorMessage } from "@/lib/api-error";
import { patientIdentifier, patientLabel, patientName } from "@/lib/patientLabel";
import { useEncodeBatch } from "../hooks/useFingerprint";

/** Encodes many patients, so that each can be compared with the others. */
export function EncodeBatchDialog({ onClose }: { onClose: () => void }) {
  const roster = useRoster();
  const encode = useEncodeBatch();
  const patients = [...(roster.data ?? [])].sort((a, b) => a.last_name.localeCompare(b.last_name));
  const [chosen, setChosen] = useState<number[] | null>(null);
  // Everyone is chosen until a box changes: a comparison is only as good as the group.
  const ids = chosen ?? patients.map((p) => p.id);
  const nameOf = (id: number) => { const p = patients.find((x) => x.id === id); return p ? patientLabel(p) : patientIdentifier({ id }); };

  return (
    <Modal open onClose={onClose} title="Encode patients" size="lg" footer={encode.isSuccess
      ? <button type="button" className="btn btn-primary" onClick={onClose}>Done</button>
      : <><button type="button" className="btn btn-ghost" onClick={onClose}>Cancel</button><button type="button" className="btn btn-primary" disabled={ids.length === 0 || encode.isPending} onClick={() => encode.mutate(ids)}>{encode.isPending ? "Encoding" : `Encode ${plural(ids.length, "patient")}`}</button></>}>
      {encode.isSuccess ? (
        <div role="status">
          <p>{plural(encode.data.encoded.length, "patient")} encoded.</p>
          {encode.data.skipped.length > 0 && <p style={{ marginTop: 8 }}>Skipped, because the record holds nothing to encode: {encode.data.skipped.map(nameOf).join(", ")}.</p>}
        </div>
      ) : (
        <>
          <p className="section-note" style={{ marginBottom: 10 }}>Encoding reads counts and categories from each record. Encoding again replaces the earlier fingerprint.</p>
          <div className="toolbar" style={{ marginBottom: 8 }}>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setChosen(null)}>Choose all</button>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setChosen([])}>Choose none</button>
          </div>
          <div className="choice-list neo-well encode-list" tabIndex={0} role="group" aria-label="Patients to encode" style={{ maxHeight: 340, overflowY: "auto" }}>
            {patients.map((p) => <label key={p.id} className="form-check"><input type="checkbox" checked={ids.includes(p.id)} onChange={() => setChosen(ids.includes(p.id) ? ids.filter((id) => id !== p.id) : [...ids, p.id])} /><span>{patientName(p, "family")}<span className="row-meta mono">{patientIdentifier(p)}</span></span></label>)}
          </div>
          {encode.isError && <p role="alert" className="form-error">{apiErrorMessage(encode.error, "The encoder stopped before it finished. Patients encoded so far are kept.")}</p>}
        </>
      )}
    </Modal>
  );
}
