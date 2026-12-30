import { useState, type FormEvent } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { Modal } from "@/components/ui/Modal";
import { createPatient } from "@/features/patient-profile/api/profileApi";
import { apiErrorMessage } from "@/lib/api-error";

const EMPTY = { mrn: "", first_name: "", last_name: "", date_of_birth: "", sex: "", race: "", ethnicity: "" };

export function AddPatientDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [form, setForm] = useState(EMPTY);
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const create = useMutation({
    mutationFn: () => createPatient(Object.fromEntries(Object.entries(form).filter(([, v]) => v !== "")) as unknown as typeof EMPTY),
    onSuccess: (patient) => {
      void queryClient.invalidateQueries({ queryKey: ["workspace"] });
      void queryClient.invalidateQueries({ queryKey: ["patients"] });
      onClose();
      navigate(`/profiles/${patient.id}`);
    },
  });

  const field = (key: keyof typeof EMPTY, label: string, props: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <div className="form-group">
      <label className="form-label" htmlFor={`patient-${key}`}>{label}</label>
      <input id={`patient-${key}`} className="form-input" value={form[key]} onChange={(e) => setForm({ ...form, [key]: e.target.value })} {...props} />
    </div>
  );

  const submit = (event: FormEvent) => {
    event.preventDefault();
    create.mutate();
  };

  return (
    <Modal open={open} onClose={onClose} title="Add patient" footer={(
      <>
        <button type="button" className="btn btn-ghost" onClick={onClose}>Cancel</button>
        <button type="submit" form="add-patient" className="btn btn-primary" disabled={create.isPending}>{create.isPending ? "Adding" : "Add patient"}</button>
      </>
    )}>
      <form id="add-patient" onSubmit={submit}>
        <p className="notice" style={{ marginBottom: 14 }}>Enter invented details only. This environment must not hold real patient data.</p>
        <div className="form-grid">
          {field("first_name", "First name", { required: true, maxLength: 255 })}
          {field("last_name", "Last name", { required: true, maxLength: 255 })}
          {field("mrn", "Medical record number", { required: true, maxLength: 100 })}
          {field("date_of_birth", "Date of birth", { type: "date" })}
          <div className="form-group">
            <label className="form-label" htmlFor="patient-sex">Sex</label>
            <select id="patient-sex" className="form-input form-select" value={form.sex} onChange={(e) => setForm({ ...form, sex: e.target.value })}>
              <option value="">Not recorded</option><option value="F">Female</option><option value="M">Male</option>
            </select>
          </div>
          {field("race", "Race", { maxLength: 100 })}
          {field("ethnicity", "Ethnicity", { maxLength: 100 })}
        </div>
        {create.isError && <p className="form-error" role="alert">{apiErrorMessage(create.error, "Unable to add the patient. Please try again.")}</p>}
      </form>
    </Modal>
  );
}
