import { useEffect } from "react";
import { Link, useParams } from "react-router-dom";
import { StateBadge } from "@/components/ui/StateBadge";
import { useSetPageTitle } from "@/components/layout/pageTitle";
import { CATEGORY_LABELS, sexLabel } from "@/config/clinical";
import { useRoster } from "@/features/workspace/api";
import { ageAt, formatDate, parseClinicalDate } from "@/lib/dates";
import { useProfileStore } from "@/stores/profileStore";
import { PROFILE_EVENT_PAGE_LIMIT, PROFILE_VIEW_SECTIONS } from "../api/profileApi";
import { PatientRecord } from "../components/PatientRecord";
import { usePatientProfile } from "../hooks/useProfiles";

export default function PatientProfilePage() {
  const patientId = Number(useParams<{ personId: string }>().personId);
  const { data: profile } = usePatientProfile(patientId, PROFILE_VIEW_SECTIONS, { eventLimit: PROFILE_EVENT_PAGE_LIMIT });
  const { data: roster } = useRoster();
  const addRecentProfile = useProfileStore((s) => s.addRecentProfile);

  const patient = profile?.patient;
  const listed = roster?.find((p) => p.id === patientId);
  const name = patient ? [patient.first_name, patient.last_name].filter(Boolean).join(" ") || patient.mrn : null;
  useSetPageTitle(name);

  useEffect(() => {
    if (patient && name) addRecentProfile({ patientId, name, mrn: patient.mrn ?? "" });
  }, [patient, name, patientId, addRecentProfile]);

  const age = patient ? ageAt(patient.date_of_birth, patient.deceased_at ? parseClinicalDate(patient.deceased_at) : undefined) : null;
  const facts = patient ? [
    age === null ? null : `${age} years`, sexLabel(patient.sex), patient.category ? CATEGORY_LABELS[patient.category] : null,
    patient.deceased_at ? `died ${formatDate(patient.deceased_at)}` : null,
  ].filter(Boolean).join(", ") : "";
  const record = listed?.case;

  return (
    <div>
      <header className="page-header">
        <div>
          <h1 className="page-title">{name ?? "Patient record"}</h1>
          {patient && <p className="page-subtitle">{listed?.primary_condition && <strong className="patient-problem">{listed.primary_condition}</strong>}{facts}<span className="mono patient-mrn">{patient.mrn}</span></p>}
        </div>
        {patient && listed && (
          <div className="page-actions">
            {record ? <><StateBadge value={record.status} /><Link className="btn btn-primary" to={`/cases/${record.id}`}>Open case</Link></>
              : <Link className="btn btn-primary" to={`/cases?new=1&patient=${patientId}`}>Start a case</Link>}
          </div>
        )}
      </header>
      {record?.clinical_question && <p className="patient-question"><span className="row-meta">Clinical question</span>{record.clinical_question}</p>}
      <PatientRecord key={patientId} patientId={patientId} />
    </div>
  );
}
