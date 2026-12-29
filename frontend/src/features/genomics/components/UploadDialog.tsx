import { useState, useRef, useEffect } from "react";
import { X, Upload, AlertCircle, CheckCircle2, Loader2, Dna } from "lucide-react";
import { useUploadVariantFile } from "../hooks/useGenomics";
import type { FileFormat, GenomeBuild } from "../types";

const FORMAT_INFO: Record<FileFormat, { label: string; ext: string; desc: string }> = {
  vcf: {
    label: "VCF",
    ext: ".vcf, .vcf.gz",
    desc: "Variant Call Format -- standard variant output from GATK, DeepVariant, FreeBayes",
  },
  maf: {
    label: "MAF",
    ext: ".maf, .maf.gz",
    desc: "Mutation Annotation Format -- output from TCGA pipelines and tumor-only callers",
  },
  cbio_maf: {
    label: "cBioPortal MAF",
    ext: ".txt, .maf",
    desc: "cBioPortal tab-delimited mutation data file",
  },
  csv: {
    label: "CSV",
    ext: ".csv",
    desc: "Comma-separated variants with sample, coordinate, allele, and gene columns",
  },
  tsv: {
    label: "TSV",
    ext: ".tsv, .txt",
    desc: "Tab-separated variants with sample, coordinate, allele, and gene columns",
  },
  fhir_genomics: {
    label: "FHIR Genomics",
    ext: ".json, .json.gz",
    desc: "FHIR R4 DiagnosticReport / Observation genomics bundle (JSON or gzipped JSON)",
  },
};

function uploadErrorMessage(error: unknown): string {
  const maybe = error as {
    response?: {
      data?: {
        message?: string;
        errors?: Record<string, string[]>;
      };
    };
    message?: string;
  };
  const fieldErrors = maybe.response?.data?.errors;
  if (fieldErrors) {
    const first = Object.values(fieldErrors).flat()[0];
    if (first) return first;
  }
  return (
    maybe.response?.data?.message ??
    "Upload failed. Please check the file format and try again."
  );
}

interface Props {
  onClose: () => void;
}

export function UploadDialog({ onClose }: Props) {
  const [file, setFile] = useState<File | null>(null);
  const [format, setFormat] = useState<FileFormat>("vcf");
  const [build, setBuild] = useState<GenomeBuild | "">("");
  const [sampleId, setSampleId] = useState("");
  const [dragOver, setDragOver] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const upload = useUploadVariantFile();

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !upload.isPending) {
        onClose();
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [onClose, upload.isPending]);

  const handleFile = (f: File) => {
    setFile(f);
    const name = f.name.toLowerCase();
    if (name.endsWith(".maf") || name.endsWith(".maf.gz")) {
      setFormat("maf");
    } else if (name.endsWith(".csv")) {
      setFormat("csv");
    } else if (name.endsWith(".tsv") || name.endsWith(".txt")) {
      setFormat("tsv");
    } else if (name.endsWith(".json") || name.endsWith(".json.gz")) {
      setFormat("fhir_genomics");
    } else {
      setFormat("vcf");
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(false);
    const f = e.dataTransfer.files[0];
    if (f) handleFile(f);
  };

  const handleSubmit = async () => {
    if (!file) return;
    try {
      await upload.mutateAsync({
        file,
        file_format: format,
        ...(build ? { genome_build: build } : {}),
        sample_id: sampleId.trim() || undefined,
      });
      onClose();
    } catch {
      // Error surfaced via upload.isError / upload.error
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="upload-variant-dialog-title"
    >
      <div className="bg-[#10102A] border border-[#1C1C48] rounded-xl shadow-2xl w-full max-w-lg mx-4">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-[#1C1C48]">
          <div className="flex items-center gap-2">
            <div className="flex items-center justify-center w-7 h-7 rounded-md bg-[#A78BFA]/12">
              <Dna size={14} style={{ color: "#A78BFA" }} aria-hidden="true" />
            </div>
            <h2 id="upload-variant-dialog-title" className="text-sm font-semibold text-[#E8ECF4]">
              Upload Variant File
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close upload dialog"
            className="text-[var(--text-muted)] hover:text-[#7A8298] transition-colors"
          >
            <X size={16} aria-hidden="true" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {/* Drop zone */}
          <div
            onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
            onDragLeave={() => setDragOver(false)}
            onDrop={handleDrop}
            onClick={() => fileRef.current?.click()}
            className={`relative flex flex-col items-center justify-center rounded-lg border-2 border-dashed py-8 cursor-pointer transition-colors ${
              dragOver
                ? "border-[#2DD4BF] bg-[#2DD4BF]/10"
                : "border-[#222256] hover:border-[#2A2A60] bg-[#0A0A18]"
            }`}
          >
            <input
              ref={fileRef}
              type="file"
              aria-label="Variant file"
              accept=".vcf,.vcf.gz,.maf,.maf.gz,.csv,.tsv,.txt,.json,.json.gz"
              className="hidden"
              onChange={(e) => { const f = e.target.files?.[0]; if (f) handleFile(f); }}
            />
            {file ? (
              <div className="flex items-center gap-2 text-[#2DD4BF]">
                <CheckCircle2 size={16} aria-hidden="true" />
                <span className="text-sm font-medium text-[#E8ECF4]">{file.name}</span>
                <span className="text-xs text-[var(--text-muted)]">({(file.size / 1024).toFixed(0)} KB)</span>
              </div>
            ) : (
              <>
                <Upload size={24} className="text-[var(--text-muted)] mb-2" aria-hidden="true" />
                <p className="text-sm text-[#7A8298]">Drop file here or click to browse</p>
                <p className="text-xs text-[var(--text-muted)] mt-1">.vcf, .maf, .csv, .tsv, .json, .json.gz</p>
              </>
            )}
          </div>

          {/* Format selector */}
          <div>
            <label className="block text-xs text-[#7A8298] mb-1.5">File Format</label>
            <div className="grid grid-cols-2 gap-2">
              {(Object.keys(FORMAT_INFO) as FileFormat[]).map((f) => (
                <button
                  key={f}
                  type="button"
                  aria-pressed={format === f}
                  onClick={() => setFormat(f)}
                  className={`text-left p-2.5 rounded-lg border text-xs transition-colors ${
                    format === f
                      ? "border-[#2DD4BF] bg-[#2DD4BF]/10 text-[#2DD4BF]"
                      : "border-[#1C1C48] hover:border-[#222256] text-[#7A8298]"
                  }`}
                >
                  <div className={`font-medium ${format === f ? "text-[#E8ECF4]" : "text-[#B4BAC8]"}`}>
                    {FORMAT_INFO[f].label}
                  </div>
                  <div className="text-[var(--text-muted)] mt-0.5">{FORMAT_INFO[f].ext}</div>
                </button>
              ))}
            </div>
            <p className="text-xs text-[var(--text-muted)] mt-1.5">{FORMAT_INFO[format].desc}</p>
          </div>

          {/* Genome build + sample ID */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="upload-genome-build" className="block text-xs text-[#7A8298] mb-1.5">
                Genome Build
              </label>
              <select
                id="upload-genome-build"
                value={build}
                onChange={(e) => setBuild(e.target.value as GenomeBuild | "")}
                className="w-full rounded-lg bg-[#0A0A18] border border-[#1C1C48] px-3 py-2 text-sm text-[#E8ECF4] focus:outline-none focus:border-[#2DD4BF] transition-colors"
              >
                <option value="">Unknown</option>
                <option value="GRCh37">GRCh37 / hg19</option>
                <option value="GRCh38">GRCh38 / hg38</option>
              </select>
            </div>
            <div>
              <label htmlFor="upload-sample-id" className="block text-xs text-[#7A8298] mb-1.5">
                Sample ID (optional)
              </label>
              <input
                id="upload-sample-id"
                type="text"
                value={sampleId}
                onChange={(e) => setSampleId(e.target.value)}
                placeholder="SAMPLE_001"
                className="w-full rounded-lg bg-[#0A0A18] border border-[#1C1C48] px-3 py-2 text-sm text-[#E8ECF4] placeholder:text-[var(--text-ghost)] focus:outline-none focus:border-[#2DD4BF] transition-colors"
              />
            </div>
          </div>

          {/* Error */}
          {upload.isError && (
            <div
              role="alert"
              className="flex items-center gap-2 rounded-lg border border-[#F0607A]/30 bg-[#F0607A]/10 p-3 text-[#F0607A] text-xs"
            >
              <AlertCircle size={14} aria-hidden="true" className="shrink-0" />
              <span>{uploadErrorMessage(upload.error)}</span>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-3 px-5 py-4 border-t border-[#1C1C48]">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-sm text-[var(--text-muted)] hover:text-[#7A8298] transition-colors"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleSubmit}
            disabled={!file || upload.isPending}
            className="inline-flex items-center gap-2 rounded-lg bg-[#2DD4BF] px-4 py-2 text-sm font-medium text-[#0A0A18] hover:bg-[#26B8A5] disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
          >
            {upload.isPending ? (
              <>
                <Loader2 size={14} className="animate-spin" aria-hidden="true" />
                Uploading &amp; queuing parse...
              </>
            ) : (
              <>
                <Upload size={14} aria-hidden="true" />
                Upload &amp; Parse
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
