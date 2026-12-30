import { useState } from "react";
import { TabBar, TabPanel } from "@/components/ui/Tabs";
import { CharacterizationTab } from "../components/CharacterizationTab";
import { SurvivalTab } from "../components/SurvivalTab";
import { TreatmentMatrixTab } from "../components/TreatmentMatrixTab";

const TABS = [
  { id: "survival", label: "Survival by variant" },
  { id: "matrix", label: "Treatment-variant matrix" },
  { id: "characterization", label: "Genomic characterization" },
];

export default function GenomicAnalysisPage() {
  const [tab, setTab] = useState("survival");
  return (
    <div className="stack">
      <header className="page-header">
        <div>
          <h1 className="page-title">Variant analysis</h1>
          <p className="page-subtitle">How recorded variants relate to survival and treatment across all patients.</p>
        </div>
      </header>
      <p role="note" className="row-meta">
        For research use. Only patients with at least one recorded variant are counted. A missing record does not confirm wild-type status, because the gene may not have been tested.
      </p>
      <TabBar tabs={TABS} activeTab={tab} onTabChange={setTab} />
      <TabPanel id="survival" active={tab === "survival"}><SurvivalTab /></TabPanel>
      <TabPanel id="matrix" active={tab === "matrix"}><TreatmentMatrixTab /></TabPanel>
      <TabPanel id="characterization" active={tab === "characterization"}><CharacterizationTab /></TabPanel>
    </div>
  );
}
