import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Upload } from "lucide-react";
import { TabBar, TabPanel } from "@/components/ui/Tabs";
import { ClinVarPanel } from "../components/ClinVarPanel";
import { DrugReferenceTab } from "../components/DrugReferenceTab";
import { GenomicCriteriaPanel } from "../components/GenomicCriteriaPanel";
import { GenomicVariantTable } from "../components/GenomicVariantTable";
import { UploadDialog } from "../components/UploadDialog";
import { UploadsTab } from "../components/UploadsTab";
import { useGeneDrugInteractions, useGenomicsStats } from "../hooks/useGenomics";

const TABS = [
  { id: "variants", label: "Variants" },
  { id: "drugs", label: "Drug associations" },
  { id: "criteria", label: "Cohort criteria" },
  { id: "uploads", label: "Uploads" },
  { id: "clinvar", label: "ClinVar reference" },
];

export default function GenomicsPage() {
  const [params, setParams] = useSearchParams();
  const [uploading, setUploading] = useState(false);
  const [gene, setGene] = useState(params.get("gene") ?? "");
  const { data: stats } = useGenomicsStats();
  const { data: interactions } = useGeneDrugInteractions();
  const requested = params.get("tab");
  const tab = TABS.some((t) => t.id === requested) ? requested! : "variants";
  const openTab = (id: string) => setParams({ tab: id }, { replace: true });

  const figures: { label: string; value: number | undefined; tab?: string; attention?: boolean }[] = [
    { label: "Variants", value: stats?.total_variants, tab: "variants" },
    { label: "Pathogenic or oncogenic", value: stats?.pathogenic_count },
    { label: "Uncertain significance", value: stats?.vus_count },
    { label: "Need patient matching", value: stats?.review_required, attention: (stats?.review_required ?? 0) > 0 },
    { label: "Files uploaded", value: stats?.total_uploads, tab: "uploads" },
  ];
  const topGenes = Object.entries(stats?.top_genes ?? {});

  return (
    <div className="stack">
      <header className="page-header">
        <div>
          <h1 className="page-title">Genomics</h1>
          <p className="page-subtitle">Every recorded variant, its classification, and the evidence it is read against.</p>
        </div>
        <div className="page-actions">
          <Link className="btn btn-ghost" to="/genomics/analysis">Variant analysis</Link>
          <Link className="btn btn-ghost" to="/genomics/tumor-board">Molecular board</Link>
          <button type="button" className="btn btn-primary" onClick={() => setUploading(true)}><Upload size={16} aria-hidden="true" /> Upload variants</button>
        </div>
      </header>

      <div className="figures">
        {figures.filter((f) => f.value !== undefined).map((f) => {
          const content = <><span className="figure-value">{f.value!.toLocaleString()}</span><span className="figure-label">{f.label}</span></>;
          return f.tab
            ? <button key={f.label} type="button" className="figure" onClick={() => openTab(f.tab!)}>{content}</button>
            : <div key={f.label} className={f.attention ? "figure is-attention" : "figure"}>{content}</div>;
        })}
      </div>

      <TabBar tabs={TABS} activeTab={tab} onTabChange={openTab} />

      <TabPanel id="variants" active={tab === "variants"}>
        {topGenes.length > 0 && (
          <div className="toolbar mb-3" role="group" aria-label="Most often recorded genes">
            {topGenes.map(([symbol, count]) => (
              <button key={symbol} type="button" className="filter-chip" aria-pressed={gene === symbol} onClick={() => setGene(gene === symbol ? "" : symbol)}>
                {symbol} <span className="num">{count.toLocaleString()}</span>
              </button>
            ))}
          </div>
        )}
        <GenomicVariantTable interactions={interactions ?? []} gene={gene} onGeneChange={setGene} />
      </TabPanel>
      <TabPanel id="drugs" active={tab === "drugs"}><DrugReferenceTab /></TabPanel>
      <TabPanel id="criteria" active={tab === "criteria"}><GenomicCriteriaPanel /></TabPanel>
      <TabPanel id="uploads" active={tab === "uploads"}><UploadsTab onUpload={() => setUploading(true)} /></TabPanel>
      <TabPanel id="clinvar" active={tab === "clinvar"}><ClinVarPanel initialGene={gene} /></TabPanel>

      {uploading && <UploadDialog onClose={() => { setUploading(false); openTab("uploads"); }} />}
    </div>
  );
}
