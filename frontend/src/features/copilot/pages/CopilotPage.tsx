import { AbbyAvatar } from "@/components/ui/AbbyAvatar";
import { OutsideModelNotice } from "@/components/ui/OutsideModelNotice";
import { useMemo } from "react";
import { PatientIdentity } from "@/components/ui/PatientIdentity";
import { useSearchParams } from "react-router-dom";
import { PatientAutocomplete } from "@/components/ui/PatientAutocomplete";
import { TabBar, TabPanel } from "@/components/ui/Tabs";
import { ageAt } from "@/lib/dates";
import { COPILOT_PROFILE_SECTIONS } from "@/features/patient-profile/api/profileApi";
import { usePatientProfile } from "@/features/patient-profile/hooks/useProfiles";
import { DrugInteractionPanel } from "../components/DrugInteractionPanel";
import { GuidelineConcordance } from "../components/GuidelineConcordance";
import { PrognosisPanel } from "../components/PrognosisPanel";
import { RareDiseasePanel } from "../components/RareDiseasePanel";
import { TrialMatchResults } from "../components/TrialMatchResults";
import { VariantPanel } from "../components/VariantPanel";
import type { PatientContext } from "../types/decision-support";

const TABS = [
  { id: "trials", label: "Trial Matching" },
  { id: "guidelines", label: "Guidelines" },
  { id: "drugs", label: "Drug Interactions" },
  { id: "genomics", label: "Genomics" },
  { id: "prognosis", label: "Prognosis" },
  { id: "rare-disease", label: "Rare Disease" },
];

const TOOLS = [
  { name: "Trial Matching", text: "Kinds of trials that fit the patient, with criteria met and likely exclusions" },
  { name: "Guidelines", text: "Whether a recommendation agrees with published guidelines" },
  { name: "Drug Interactions", text: "Interactions among recorded medications and one you might add" },
  { name: "Genomics", text: "What a variant means and which treatments target it" },
  { name: "Prognosis", text: "Risk scores from the patient's record" },
  { name: "Rare Disease", text: "Rare diseases that could explain a set of findings" },
];

export default function CopilotPage() {
  const [params, setParams] = useSearchParams();
  const id = params.get("patient");
  const patientId = id && /^\d+$/.test(id) && Number.isSafeInteger(Number(id)) && Number(id) > 0 ? Number(id) : null;
  const tab = TABS.find(({ id }) => id === params.get("tab"))?.id ?? "trials";
  const { data: profile, isError } = usePatientProfile(patientId, COPILOT_PROFILE_SECTIONS);

  const context: PatientContext | null = useMemo(() => {
    if (!patientId || !profile) return null;
    const names = (items: { concept_name: string }[] | undefined) => [...new Set((items ?? []).map((item) => item.concept_name).filter(Boolean))];
    return {
      patient_id: patientId,
      conditions: names(profile.conditions),
      medications: names(profile.medications),
      age: ageAt(profile.patient.date_of_birth) ?? undefined,
      sex: profile.patient.sex ?? undefined,
    };
  }, [patientId, profile]);

  function update(change: Record<string, string>, replace = false) {
    setParams((current) => new URLSearchParams({ ...Object.fromEntries(current), ...change }), { replace });
  }

  return (
    <div className="page copilot">
      <header className="page-header">
        <AbbyAvatar size={52} />
        <div style={{ flex: 1 }}>
          <h1 className="page-title">Abby Copilot</h1>
          <p className="page-subtitle">Six tools that read a patient's record and suggest what to look at next. Each runs only when you start it.</p>
        </div>
      </header>
      <p role="note" aria-label="Research use only" className="notice notice-warning">Research use only. Check every trial, guideline, interaction, score and diagnosis against its primary source.</p>
      <OutsideModelNotice />
      <div className="toolbar panel copilot-picker">
        <label htmlFor="copilot-patient-search" className="form-label">Patient</label>
        <PatientAutocomplete clearOnSelect id="copilot-patient-search" ariaLabel="Search patient by name, MRN, or ID" placeholder="Search patient by name, MRN, or ID" submitLabel="Load Patient" onSelect={(id) => update({ patient: String(id) })} />
      </div>
      {id !== null && !patientId && <p role="alert" className="notice notice-critical">Invalid patient ID. Select a patient to continue.</p>}
      {patientId && !isError && !profile && <p role="status" className="panel-empty">Loading patient record…</p>}
      {patientId && isError && <p role="alert" className="notice notice-critical">Patient {patientId} could not be loaded. Check the ID, or search by name or MRN.</p>}
      {!patientId && (
        <section className="panel">
          <div className="section-head"><h2 className="section-title">Select a patient to begin</h2></div>
          <dl className="copilot-tools">{TOOLS.map(({ name, text }) => <div className="neo-well" key={name}><dt>{name}</dt><dd>{text}</dd></div>)}</dl>
        </section>
      )}
      {patientId && !isError && profile && context && (
        <>
          <PatientIdentity variant="case" patient={profile.patient}>
              <span className="section-note">
                {[context.age !== undefined && `${context.age} years`, context.sex, `${context.conditions.length} conditions`, `${context.medications.length} medications`].filter(Boolean).join(", ")}
              </span>
          </PatientIdentity>
          <TabBar label="Copilot tools" tabs={TABS} activeTab={tab} onTabChange={(id) => update({ tab: id }, true)} />
          <TabPanel key={`trials-${patientId}`} id="trials" active={tab === "trials"}><TrialMatchResults patientContext={context} /></TabPanel>
          <TabPanel key={`guidelines-${patientId}`} id="guidelines" active={tab === "guidelines"}><GuidelineConcordance patientContext={context} /></TabPanel>
          <TabPanel key={`drugs-${patientId}`} id="drugs" active={tab === "drugs"}><DrugInteractionPanel currentMedications={context.medications} /></TabPanel>
          <TabPanel key={`genomics-${patientId}`} id="genomics" active={tab === "genomics"}><VariantPanel /></TabPanel>
          <TabPanel key={`prognosis-${patientId}`} id="prognosis" active={tab === "prognosis"}><PrognosisPanel patientContext={context} /></TabPanel>
          <TabPanel key={`rare-disease-${patientId}`} id="rare-disease" active={tab === "rare-disease"}><RareDiseasePanel patientContext={context} /></TabPanel>
        </>
      )}
    </div>
  );
}
