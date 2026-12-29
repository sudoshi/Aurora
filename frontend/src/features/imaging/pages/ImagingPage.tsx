import { useState, useRef, type KeyboardEvent } from "react";
import { ScanLine, BarChart3, Filter, Brain, Activity } from "lucide-react";
import PatientImagingTimeline from "../components/PatientImagingTimeline";
import { ImagingStatsBar } from "../components/ImagingStatsBar";
import { ImagingStudiesTab } from "../components/ImagingStudiesTab";
import { ImagingFeaturesTab } from "../components/ImagingFeaturesTab";
import { ImagingCriteriaTab } from "../components/ImagingCriteriaTab";
import { ImagingAnalyticsTab } from "../components/ImagingAnalyticsTab";

const TABS = [
  { id: "studies", label: "Studies", icon: ScanLine },
  { id: "features", label: "AI Features", icon: Brain },
  { id: "criteria", label: "Imaging Criteria", icon: Filter },
  { id: "timeline", label: "Patient Timeline", icon: Activity },
  { id: "analytics", label: "Population Analytics", icon: BarChart3 },
] as const;

type Tab = (typeof TABS)[number]["id"];

export default function ImagingPage() {
  const [tab, setTab] = useState<Tab>("studies");
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const handleTabKeyDown = (e: KeyboardEvent<HTMLButtonElement>, idx: number) => {
    let nextIdx: number | null = null;
    if (e.key === "ArrowRight") nextIdx = (idx + 1) % TABS.length;
    else if (e.key === "ArrowLeft") nextIdx = (idx - 1 + TABS.length) % TABS.length;
    else if (e.key === "Home") nextIdx = 0;
    else if (e.key === "End") nextIdx = TABS.length - 1;

    if (nextIdx !== null) {
      e.preventDefault();
      setTab(TABS[nextIdx].id);
      tabRefs.current[nextIdx]?.focus();
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center gap-3">
        <div className="flex items-center justify-center w-9 h-9 rounded-md bg-[#60A5FA]/12 flex-shrink-0">
          <ScanLine size={18} style={{ color: "#60A5FA" }} aria-hidden="true" />
        </div>
        <div>
          <h1 className="text-2xl font-bold text-[#E8ECF4]">Medical Imaging</h1>
          <p className="text-sm text-[var(--text-muted)]">
            Longitudinal imaging analysis, treatment response assessment, and outcomes research
          </p>
        </div>
      </div>

      <ImagingStatsBar />

      {/* Accessible tab bar */}
      <div role="tablist" aria-label="Medical imaging views" className="flex gap-1 border-b border-[#1C1C48] overflow-x-auto">
        {TABS.map(({ id, label, icon: Icon }, idx) => {
          const active = tab === id;
          return (
            <button
              key={id}
              ref={(el) => {
                tabRefs.current[idx] = el;
              }}
              id={`imaging-tab-${id}`}
              type="button"
              role="tab"
              aria-selected={active}
              aria-controls={`imaging-panel-${id}`}
              tabIndex={active ? 0 : -1}
              onClick={() => setTab(id)}
              onKeyDown={(e) => handleTabKeyDown(e, idx)}
              className={`flex items-center gap-1.5 whitespace-nowrap px-4 py-2.5 text-sm font-medium border-b-2 transition-colors -mb-px ${
                active
                  ? "border-[#2DD4BF] text-[#2DD4BF]"
                  : "border-transparent text-[var(--text-muted)] hover:text-[#E8ECF4]"
              }`}
            >
              <Icon size={14} aria-hidden="true" />
              {label}
            </button>
          );
        })}
      </div>

      <div
        id={`imaging-panel-${tab}`}
        role="tabpanel"
        aria-labelledby={`imaging-tab-${tab}`}
      >
        {tab === "timeline" && <PatientImagingTimeline />}
        {tab === "studies" && <ImagingStudiesTab />}
        {tab === "features" && <ImagingFeaturesTab />}
        {tab === "criteria" && <ImagingCriteriaTab />}
        {tab === "analytics" && <ImagingAnalyticsTab />}
      </div>
    </div>
  );
}
