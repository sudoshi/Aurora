import { useEffect } from "react";
import { Link, useParams } from "react-router-dom";
import { StateBadge } from "@/components/ui/StateBadge";
import { PatientIdentity } from "@/components/ui/PatientIdentity";
import { CATEGORY_LABELS, sexLabel } from "@/config/clinical";
import { useRoster } from "@/features/workspace/api";
import { ageAt, formatDate, parseClinicalDate } from "@/lib/dates";
import { useProfileStore } from "@/stores/profileStore";
import { PROFILE_EVENT_PAGE_LIMIT, PROFILE_VIEW_SECTIONS } from "../api/profileApi";
import { PatientRecord } from "../components/PatientRecord";
import { usePatientProfile } from "../hooks/useProfiles";

export default function PatientProfilePage() {
  const patientId = Number(useParams<{ personId: string }>().personId);
  const { data: profile, isError } = usePatientProfile(patientId, PROFILE_VIEW_SECTIONS, { eventLimit: PROFILE_EVENT_PAGE_LIMIT });
  const { data: roster } = useRoster();
  const addRecentProfile = useProfileStore((s) => s.addRecentProfile);

  const patient = isError ? undefined : profile?.patient;
  const listed = roster?.find((p) => p.id === patientId);
  const name = patient ? [patient.first_name, patient.last_name].filter(Boolean).join(" ") || patient.mrn : null;

  useEffect(() => {
    if (patient && name) addRecentProfile({ patientId, name, mrn: patient.mrn ?? "" });
  }, [patient, name, patientId, addRecentProfile]);

  const age = patient ? ageAt(patient.date_of_birth, patient.deceased_at ? parseClinicalDate(patient.deceased_at) : undefined) : null;
  const facts = patient ? [
    age === null || age < 0 ? null : `${age} years`, sexLabel(patient.sex), patient.category ? CATEGORY_LABELS[patient.category] : null,
  ].filter(Boolean).join(", ") : "";
  const record = listed?.case;

  return (
    <div>
      {patient ? (
        <PatientIdentity patient={patient} variant="profile">
          {patient.deceased_at && <strong className="patient-deceased">Died {formatDate(patient.deceased_at)}</strong>}
        </PatientIdentity>
      ) : <h1 className="page-title">Patient record</h1>}
      {patient && <header className="page-header patient-identity">
        <div className="patient-identity-main">
          {listed?.primary_condition && <strong className="patient-problem">{listed.primary_condition}</strong>}
          {facts && <p className="page-subtitle">{facts}</p>}
        </div>
        {patient && listed && (
          <div className="page-actions">
            {record ? <><StateBadge value={record.status} /><Link className="btn btn-primary" to={`/cases/${record.id}`}>Open case</Link></>
              : <Link className="btn btn-primary" to={`/cases?new=1&patient=${patientId}`}>Start a case</Link>}
          </div>
        )}
        {record?.clinical_question && <p className="patient-question neo-well"><span className="row-meta">Clinical question</span>{record.clinical_question}</p>}
      </header>}
      <PatientRecord key={patientId} patientId={patientId} />
    </div>
  );
}
