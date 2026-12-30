import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/Button";
import { authApi } from "@/features/auth/api/authApi";
import { apiErrorMessage } from "@/lib/api-error";
import { useAuthStore } from "@/stores/authStore";

const EMPTY = { current_password: "", new_password: "", new_password_confirmation: "" };
const MIN_LENGTH = 8;

const FIELDS = [
  { key: "current_password", id: "account-current-password", label: "Current password", autoComplete: "current-password" },
  { key: "new_password", id: "account-new-password", label: "New password", autoComplete: "new-password" },
  { key: "new_password_confirmation", id: "account-confirm-password", label: "New password again", autoComplete: "new-password" },
] as const;

export function AccountSecurityTab() {
  const user = useAuthStore((state) => state.user);
  const setAuth = useAuthStore((state) => state.setAuth);
  const updateUser = useAuthStore((state) => state.updateUser);
  const [form, setForm] = useState(EMPTY);
  const [state, setState] = useState<"idle" | "saving" | "saved">("idle");
  const [error, setError] = useState<string | null>(null);
  const matches = form.new_password === form.new_password_confirmation;
  const ready = form.current_password.length > 0 && form.new_password.length >= MIN_LENGTH && matches && state !== "saving";

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!ready) return;
    setState("saving");
    setError(null);
    try {
      const { data } = await authApi.changePassword(form.current_password, form.new_password, form.new_password_confirmation);
      const token = data.token ?? data.access_token;
      if (token && data.user) setAuth(token, data.user);
      else if (data.user) updateUser(data.user);
      setForm(EMPTY);
      setState("saved");
    } catch (cause) {
      setError(apiErrorMessage(cause, "The password was not changed. Try again."));
      setState("idle");
    }
  }

  return (
    <div className="stack">
      <section className="panel settings-card" aria-labelledby="account-identity-title">
        <div className="settings-card-head">
          <h2 className="section-title" id="account-identity-title">Account identity</h2>
          <span className="section-note">An administrator can change your email address and roles.</span>
        </div>
        <div className="settings-well">
          <dl className="definition">
            <dt>Sign-in email</dt><dd>{user?.email}</dd>
            <dt>Roles</dt><dd>{user?.roles?.join(", ") || "None"}</dd>
          </dl>
        </div>
      </section>
      <form className="panel settings-card" onSubmit={(event) => void submit(event)}>
        <div style={{ maxWidth: 440 }}>
          <h2 className="section-title" style={{ marginBottom: 14 }}>Change password</h2>
          {FIELDS.map(({ key, id, label, autoComplete }) => (
            <div key={key} className="form-group">
              <label className="form-label" htmlFor={id}>{label}</label>
              <input id={id} type="password" autoComplete={autoComplete} className="form-input" value={form[key]} onChange={(event) => { setState("idle"); setForm({ ...form, [key]: event.target.value }); }} />
              {key === "new_password" && <p className="form-helper">At least {MIN_LENGTH} characters.</p>}
              {key === "new_password_confirmation" && form[key] !== "" && !matches && <p role="alert" className="form-error">The two new passwords differ.</p>}
            </div>
          ))}
          {error && <p role="alert" className="form-error">{error}</p>}
          <div className="toolbar">
            <Button type="submit" variant="primary" disabled={!ready}>{state === "saving" ? "Changing" : "Change password"}</Button>
            {state === "saved" && <span role="status" className="settings-saved">Password changed. Other sessions were signed out.</span>}
          </div>
        </div>
      </form>
    </div>
  );
}
