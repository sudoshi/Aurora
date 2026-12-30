import { Download } from "lucide-react";
import { downloadJson } from "@/features/genomics/utils/downloadJson";
import { useExportPhenopacket } from "../hooks/useRareDisease";

export function PhenopacketExportButton({ odysseyId }: { odysseyId: number }) {
  const exporting = useExportPhenopacket();
  return (
    <>
      <button type="button" className="btn btn-secondary" disabled={exporting.isPending}
        onClick={() => exporting.mutate(odysseyId, { onSuccess: (packet) => downloadJson(packet, `aurora-odyssey-${odysseyId}.json`) })}>
        <Download size={15} aria-hidden="true" /> {exporting.isPending ? "Exporting" : "Export Phenopacket"}
      </button>
      {exporting.isError && <p role="alert" className="form-error">Unable to export Phenopacket right now. Please try again.</p>}
    </>
  );
}
