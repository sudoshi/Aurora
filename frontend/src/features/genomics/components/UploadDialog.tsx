import { useId, useRef, useState, type DragEvent } from "react";
import { Upload } from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { apiErrorMessage } from "@/lib/api-error";
import { useUploadVariantFile } from "../hooks/useGenomics";
import type { FileFormat, GenomeBuild } from "../types";

const FORMATS: { id: FileFormat; label: string; ext: string; desc: string }[] = [
  { id: "vcf", label: "VCF", ext: ".vcf, .vcf.gz", desc: "Variant Call Format, as written by GATK, DeepVariant or FreeBayes." },
  { id: "maf", label: "MAF", ext: ".maf, .maf.gz", desc: "Mutation Annotation Format, from TCGA pipelines and tumor-only callers." },
  { id: "cbio_maf", label: "cBioPortal MAF", ext: ".txt, .maf", desc: "Tab-separated mutation file exported from cBioPortal." },
  { id: "csv", label: "CSV", ext: ".csv", desc: "Comma-separated, with sample, coordinate, allele and gene columns." },
  { id: "tsv", label: "TSV", ext: ".tsv, .txt", desc: "Tab-separated, with sample, coordinate, allele and gene columns." },
  { id: "fhir_genomics", label: "FHIR Genomics", ext: ".json, .json.gz", desc: "FHIR R4 bundle of a DiagnosticReport and its Observations." },
];

function formatOf(filename: string): FileFormat {
  const name = filename.toLowerCase();
  if (/\.maf(\.gz)?$/.test(name)) return "maf";
  if (name.endsWith(".csv")) return "csv";
  if (/\.(tsv|txt)$/.test(name)) return "tsv";
  if (/\.json(\.gz)?$/.test(name)) return "fhir_genomics";
  return "vcf";
}

export function UploadDialog({ onClose }: { onClose: () => void }) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [format, setFormat] = useState<FileFormat>("vcf");
  const [build, setBuild] = useState<GenomeBuild | "">("");
  const [sampleId, setSampleId] = useState("");
  const [over, setOver] = useState(false);
  const upload = useUploadVariantFile();

  const choose = (chosen: File | undefined) => {
    if (!chosen) return;
    setFile(chosen);
    setFormat(formatOf(chosen.name));
  };
  const drop = (event: DragEvent) => {
    event.preventDefault();
    setOver(false);
    choose(event.dataTransfer.files[0]);
  };
  const close = () => { if (!upload.isPending) onClose(); };
  const submit = () => {
    if (!file) return;
    upload.mutate(
      { file, file_format: format, ...(build ? { genome_build: build } : {}), sample_id: sampleId.trim() || undefined },
      { onSuccess: onClose },
    );
  };

  return (
    <Modal open onClose={close} title="Upload variants" size="lg" footer={
      <>
        <button type="button" className="btn btn-ghost" onClick={close} disabled={upload.isPending}>Cancel</button>
        <button type="button" className="btn btn-primary" onClick={submit} disabled={!file || upload.isPending}>{upload.isPending ? "Uploading" : "Upload & parse"}</button>
      </>
    }>
      <div className="stack">
        <div>
          <input ref={input} type="file" aria-label="Variant file" className="sr-only" tabIndex={-1} accept=".vcf,.vcf.gz,.maf,.maf.gz,.csv,.tsv,.txt,.json,.json.gz" onChange={(e) => choose(e.target.files?.[0])} />
          <button type="button" className={`dropzone ${over ? "is-over" : ""}`} onClick={() => input.current?.click()}
            onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={drop}>
            <Upload size={20} aria-hidden="true" />
            <strong>{file ? file.name : "Drop a file here, or choose one"}</strong>
            <span>{file ? `${Math.max(1, Math.round(file.size / 1024)).toLocaleString()} KB. Choose another file to replace it.` : "VCF, MAF, CSV, TSV or FHIR JSON"}</span>
          </button>
        </div>

        <fieldset>
          <legend className="form-label">File format</legend>
          <div className="choice-grid">
            {FORMATS.map((f) => (
              <button key={f.id} type="button" className="choice" aria-pressed={format === f.id} onClick={() => setFormat(f.id)}>
                <strong>{f.label}</strong><span>{f.ext}</span>
              </button>
            ))}
          </div>
          <p className="form-helper">{FORMATS.find((f) => f.id === format)?.desc}</p>
        </fieldset>

        <div className="form-grid">
          <div className="form-group">
            <label className="form-label" htmlFor={`${id}-build`}>Genome build</label>
            <select id={`${id}-build`} className="form-input form-select" value={build} onChange={(e) => setBuild(e.target.value as GenomeBuild | "")}>
              <option value="">Unknown</option>
              <option value="GRCh37">GRCh37 / hg19</option>
              <option value="GRCh38">GRCh38 / hg38</option>
            </select>
          </div>
          <div className="form-group">
            <label className="form-label" htmlFor={`${id}-sample`}>Sample ID (optional)</label>
            <input id={`${id}-sample`} className="form-input" placeholder="SAMPLE_001" value={sampleId} aria-describedby={`${id}-sample-help`} onChange={(e) => setSampleId(e.target.value)} />
            <p id={`${id}-sample-help`} className="form-helper">Used to match variants to a patient when it equals an MRN.</p>
          </div>
        </div>
        {upload.isError && <p className="form-error" role="alert">{apiErrorMessage(upload.error, "The file was not uploaded. Check its format and try again.")}</p>}
      </div>
    </Modal>
  );
}
