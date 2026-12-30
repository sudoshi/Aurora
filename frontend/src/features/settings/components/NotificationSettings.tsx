import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { QueryErrorState } from "@/components/ui/QueryErrorState";
import { useNotificationPreferences, useUpdateNotificationPreferences } from "../hooks/useNotificationPreferences";
import type { NotificationPreferences } from "../types/notifications";

type Granular = NotificationPreferences["notification_preferences"];

const EVENTS: { key: Exclude<keyof Granular, "daily_digest_mode">; label: string; text: string }[] = [
  { key: "analysis_completed", label: "Analysis completed", text: "A clinical analysis finished" },
  { key: "analysis_failed", label: "Analysis failed", text: "A clinical analysis stopped with an error" },
  { key: "case_reviewed", label: "Case reviewed", text: "A case review was completed" },
  { key: "study_completed", label: "Study completed", text: "A study run finished" },
  { key: "daily_digest", label: "Daily digest", text: "A morning summary of service health and data quality" },
];

const DIGEST_MODES = [
  { value: "always", label: "Every morning at 9" },
  { value: "alerts_only", label: "Only when something needs attention" },
] as const;

/** The server explains why preferences were not stored, even on a 500, so its message is shown. */
function saveErrorMessage(error: unknown): string {
  const message = (error as { response?: { data?: { message?: unknown } } })?.response?.data?.message;
  return typeof message === "string" && message ? message : "Failed to save notification preferences. Please try again.";
}

export function NotificationSettings() {
  const { data, isLoading, isError, isFetching, refetch } = useNotificationPreferences();
  if (isLoading) return <div role="status" aria-label="Loading notification preferences" className="skeleton skeleton-card" />;
  if (isError || !data) return <QueryErrorState message="Failed to load notification preferences." onRetry={() => void refetch()} isRetrying={isFetching} />;
  return <PreferencesForm saved={data} />;
}

function PreferencesForm({ saved }: { saved: NotificationPreferences }) {
  const update = useUpdateNotificationPreferences();
  const [form, setForm] = useState(saved);
  const events = form.notification_preferences;

  function change(patch: Partial<NotificationPreferences>) {
    update.reset();
    setForm((current) => ({ ...current, ...patch }));
  }
  const changeEvents = (patch: Partial<Granular>) => change({ notification_preferences: { ...events, ...patch } });

  return (
    <div className="stack">
      <p role="note" className="notice notice-warning settings-beta-banner">Your choices are saved, with external delivery disabled in beta: no email or SMS is sent. Notifications inside Aurora still arrive under the bell.</p>
      <section className="panel settings-card">
        <h2 className="section-title">Send to</h2>
        <ul className="rows settings-switch-list">
          <SwitchRow label="Email notifications" text="To your sign-in address" checked={Boolean(form.notification_email)} onChange={(on) => change({ notification_email: on })} />
          <SwitchRow label="SMS notifications" text="To the phone number below" checked={Boolean(form.notification_sms)} onChange={(on) => change({ notification_sms: on })} />
        </ul>
        {form.notification_sms && (
          <div className="settings-subwell">
            <div className="form-group" style={{ maxWidth: 320 }}>
              <label className="form-label" htmlFor="notification-phone-number">Phone number</label>
              <input id="notification-phone-number" type="tel" className="form-input" value={form.phone_number ?? ""} onChange={(event) => change({ phone_number: event.target.value || null })} />
            </div>
          </div>
        )}
      </section>
      <section className="panel settings-card">
        <h2 className="section-title">Tell me about</h2>
        <ul className="rows settings-switch-list">
          {EVENTS.map(({ key, label, text }) => <SwitchRow key={key} label={label} text={text} checked={events[key] === true} onChange={(on) => changeEvents({ [key]: on })} />)}
        </ul>
        {events.daily_digest && (
          <div className="settings-subwell">
            <fieldset className="theme-fieldset">
              <legend className="form-label">When to send the digest</legend>
              {DIGEST_MODES.map(({ value, label }) => (
                <label key={value} className="form-check" style={{ padding: "3px 0" }}>
                  <input type="radio" name="daily_digest_mode" checked={events.daily_digest_mode === value} onChange={() => changeEvents({ daily_digest_mode: value })} />{label}
                </label>
              ))}
            </fieldset>
          </div>
        )}
      </section>
      {update.isError && <p role="alert" className="form-error">{saveErrorMessage(update.error)}</p>}
      <div className="toolbar">
        <Button variant="primary" disabled={update.isPending} onClick={() => update.mutate(form)}>{update.isPending ? "Saving" : "Save preferences"}</Button>
        {update.isSuccess && <span role="status" className="settings-saved">Saved</span>}
      </div>
    </div>
  );
}

function SwitchRow({ label, text, checked, onChange }: { label: string; text: string; checked: boolean; onChange: (on: boolean) => void }) {
  return (
    <li className="row">
      <span className="row-main"><span className="row-title">{label}</span><span className="row-meta">{text}</span></span>
      <button type="button" role="switch" aria-label={label} aria-checked={checked} className={checked ? "toggle active" : "toggle"} onClick={() => onChange(!checked)} />
    </li>
  );
}
