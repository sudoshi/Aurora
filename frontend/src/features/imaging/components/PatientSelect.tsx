import { useRoster } from "@/features/workspace/api";

interface PatientSelectProps {
  value: number | null;
  onChange: (id: number | null) => void;
  label: string;
  empty: string;
  id?: string;
  className?: string;
}

/** Chooses a patient by name. The label is visible when an id is given, and read aloud otherwise. */
export function PatientSelect({ value, onChange, label, empty, id, className }: PatientSelectProps) {
  const roster = useRoster();
  const patients = [...(roster.data ?? [])].sort((a, b) => a.last_name.localeCompare(b.last_name) || a.first_name.localeCompare(b.first_name));
  return (
    <select id={id} aria-label={id ? undefined : label} className={`form-input form-select ${className ?? ""}`} value={value ?? ""} onChange={(e) => onChange(e.target.value ? Number(e.target.value) : null)}>
      <option value="">{roster.isLoading ? "Loading patients" : roster.isError ? "Patients could not be loaded" : empty}</option>
      {value !== null && roster.data && !patients.some((p) => p.id === value) && <option value={value}>Patient {value}</option>}
      {patients.map((p) => <option key={p.id} value={p.id}>{p.last_name}, {p.first_name} ({p.mrn})</option>)}
    </select>
  );
}
