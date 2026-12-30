import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/Button";
import { apiErrorMessage } from "@/lib/api-error";
import { useAuthStore } from "@/stores/authStore";
import type { User } from "@/types/models";
import { useUpdateProfile } from "../hooks/useProfile";
import { AvatarUpload } from "./AvatarUpload";

const FIELDS = [
  { key: "name", label: "Name", type: "text" },
  { key: "phone_number", label: "Phone", type: "tel" },
  { key: "job_title", label: "Job title", type: "text" },
  { key: "department", label: "Department", type: "text" },
  { key: "organization", label: "Organization", type: "text" },
] as const;

const BIO_LENGTH = 2000;

type ProfileForm = Record<(typeof FIELDS)[number]["key"] | "bio", string>;

function toForm(user: User | null): ProfileForm {
  return {
    name: user?.name ?? "",
    phone_number: user?.phone_number ?? "",
    job_title: user?.job_title ?? "",
    department: user?.department ?? "",
    organization: user?.organization ?? "",
    bio: user?.bio ?? "",
  };
}

export function ProfileTab() {
  const user = useAuthStore((state) => state.user);
  const update = useUpdateProfile();
  const [form, setForm] = useState(() => toForm(user));

  function change(key: keyof ProfileForm, value: string) {
    update.reset();
    setForm((current) => ({ ...current, [key]: value }));
  }

  function save(event: FormEvent) {
    event.preventDefault();
    const { name, ...optional } = form;
    update.mutate({
      name: name.trim(),
      phone_number: optional.phone_number || null,
      job_title: optional.job_title || null,
      department: optional.department || null,
      organization: optional.organization || null,
      bio: optional.bio || null,
    });
  }

  return (
    <div className="stack">
      <section className="panel settings-card" aria-label="Profile photo">
        <AvatarUpload />
      </section>
      <form className="panel settings-card" onSubmit={save}>
        <div className="settings-card-head">
          <h2 className="section-title">Profile details</h2>
          <span className="section-note">Shown alongside your notes, cases and commons posts.</span>
        </div>
        <div className="form-grid">
          {FIELDS.map(({ key, label, type }) => (
            <div key={key} className="form-group">
              <label className="form-label" htmlFor={`profile-${key}`}>{label}</label>
              <input id={`profile-${key}`} type={type} required={key === "name"} className="form-input" value={form[key]} onChange={(event) => change(key, event.target.value)} />
            </div>
          ))}
        </div>
        <div className="form-group">
          <label className="form-label" htmlFor="profile-bio">Bio</label>
          <textarea id="profile-bio" className="form-input form-textarea" rows={4} maxLength={BIO_LENGTH} aria-describedby="profile-bio-help" value={form.bio} onChange={(event) => change("bio", event.target.value)} />
          <p id="profile-bio-help" className="form-helper">Your clinical interests and background. {BIO_LENGTH - form.bio.length} characters left.</p>
        </div>
        {update.isError && <p role="alert" className="form-error">{apiErrorMessage(update.error, "The profile was not saved. Try again.")}</p>}
        <div className="toolbar">
          <Button type="submit" variant="primary" disabled={update.isPending || !form.name.trim()}>{update.isPending ? "Saving" : "Save profile"}</Button>
          {update.isSuccess && <span role="status" className="settings-saved">Saved</span>}
        </div>
      </form>
    </div>
  );
}
