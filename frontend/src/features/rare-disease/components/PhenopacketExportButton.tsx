import { useState } from "react";
import { Download } from "lucide-react";
import { useExportPhenopacket } from "../hooks/useRareDisease";

export function PhenopacketExportButton({ odysseyId }: { odysseyId: number }) {
  const exportMut = useExportPhenopacket();
  const [exportError, setExportError] = useState<string | null>(null);

  function run() {
    setExportError(null);
    exportMut.mutate(odysseyId, {
      onSuccess: (packet) => {
        setExportError(null);
        const blob = new Blob([JSON.stringify(packet, null, 2)], { type: "application/json" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `aurora-odyssey-${odysseyId}.json`;
        a.click();
        URL.revokeObjectURL(url);
      },
      onError: () => {
        setExportError("Unable to export Phenopacket right now. Please try again.");
      },
    });
  }

  return (
    <div className="inline-flex flex-col items-start gap-1">
      <button
        type="button"
        onClick={run}
        disabled={exportMut.isPending}
        aria-busy={exportMut.isPending}
        className="inline-flex items-center gap-1 rounded-md border border-[var(--surface-elevated)] px-3 py-1 text-sm text-[var(--text-secondary)] hover:bg-[var(--surface-elevated)] disabled:opacity-50"
      >
        <Download size={14} aria-hidden="true" />{" "}
        {exportMut.isPending ? "Exporting…" : "Export Phenopacket"}
      </button>
      {exportError && (
        <p role="alert" className="text-xs text-[var(--critical)]">
          {exportError}
        </p>
      )}
    </div>
  );
}
