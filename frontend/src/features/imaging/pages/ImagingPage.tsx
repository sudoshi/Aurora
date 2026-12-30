import { useSearchParams } from "react-router-dom";
import { TabBar, TabPanel } from "@/components/ui/Tabs";
import { ImagingAnalyticsTab } from "../components/ImagingAnalyticsTab";
import { ImagingCriteriaTab } from "../components/ImagingCriteriaTab";
import { ImagingFeaturesTab } from "../components/ImagingFeaturesTab";
import { ImagingStatsBar } from "../components/ImagingStatsBar";
import { ImagingStudiesTab } from "../components/ImagingStudiesTab";
import PatientImagingTimeline from "../components/PatientImagingTimeline";

const TABS = [
  { id: "studies", label: "Studies" },
  { id: "timeline", label: "Patient history" },
  { id: "features", label: "AI features" },
  { id: "criteria", label: "Imaging criteria" },
  { id: "analytics", label: "Population" },
];

export default function ImagingPage() {
  const [params, setParams] = useSearchParams();
  const requested = params.get("tab");
  const tab = TABS.some((t) => t.id === requested) ? requested! : "studies";

  return (
    <div className="stack">
      <header className="page-header" style={{ marginBottom: 0 }}>
        <div>
          <h1 className="page-title">Medical imaging</h1>
          <p className="page-subtitle">Every study in the workspace, what was measured on it, and how each patient's disease responded.</p>
        </div>
      </header>
      <ImagingStatsBar />
      <TabBar tabs={TABS} activeTab={tab} onTabChange={(id) => setParams(id === "studies" ? {} : { tab: id }, { replace: true })} />
      <TabPanel id="studies" active={tab === "studies"}><ImagingStudiesTab /></TabPanel>
      <TabPanel id="timeline" active={tab === "timeline"}><PatientImagingTimeline /></TabPanel>
      <TabPanel id="features" active={tab === "features"}><ImagingFeaturesTab /></TabPanel>
      <TabPanel id="criteria" active={tab === "criteria"}><ImagingCriteriaTab /></TabPanel>
      <TabPanel id="analytics" active={tab === "analytics"}><ImagingAnalyticsTab /></TabPanel>
    </div>
  );
}
