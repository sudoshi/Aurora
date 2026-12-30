import { useState, type FormEvent } from "react";
import { X } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { QueryErrorState } from "@/components/ui/QueryErrorState";
import { apiErrorMessage } from "@/lib/api-error";
import { useAbbyProfile } from "../hooks/useAbbyProfile";
import type { AbbyUserProfile } from "../types/memory";

/** Limits of PUT /abby/profile. */
const MAX_ITEMS = 20;
const MAX_LENGTH = 100;

type Verbosity = NonNullable<AbbyUserProfile["interaction_preferences"]["verbosity"]>;

const ANSWER_LENGTHS: { value: Verbosity; label: string }[] = [
  { value: "terse", label: "Short" },
  { value: "normal", label: "Standard" },
  { value: "verbose", label: "Detailed" },
];

const LEVELS = [
  { value: 0.25, label: "Learning" },
  { value: 0.5, label: "Working knowledge" },
  { value: 0.75, label: "Experienced" },
  { value: 1, label: "Expert" },
];

const nearestLevel = (value: number) => LEVELS.reduce((best, level) => (Math.abs(level.value - value) < Math.abs(best.value - value) ? level : best)).value;

export function AbbyProfilePanel() {
  const { profile, isLoading, error, refetch, update, reset } = useAbbyProfile();
  if (isLoading) return <div role="status" aria-label="Loading your Abby profile" className="skeleton skeleton-card" />;
  if (error || !profile) return <QueryErrorState message="Unable to load your Abby profile." onRetry={() => void refetch()} />;
  return <ProfileForm key={JSON.stringify(profile)} profile={profile} update={update} reset={reset} />;
}

type ProfileFormProps = { profile: AbbyUserProfile } & Pick<ReturnType<typeof useAbbyProfile>, "update" | "reset">;

/** Remounts when the stored profile changes; the mutations live above it so "Saved" survives that. */
function ProfileForm({ profile, update, reset }: ProfileFormProps) {
  const [interests, setInterests] = useState<string[]>(profile.research_interests ?? []);
  const [domains, setDomains] = useState<Record<string, number>>({ ...profile.expertise_domains });
  const [verbosity, setVerbosity] = useState<Verbosity>(profile.interaction_preferences?.verbosity ?? "normal");
  const [confirming, setConfirming] = useState(false);
  const names = Object.keys(domains);

  function save() {
    update.mutate({ research_interests: interests, expertise_domains: domains, interaction_preferences: { verbosity } });
  }

  return (
    <div className="stack">
      <p className="section-note">Abby uses this to pitch its answers to you. Only you can see it.</p>
      <section>
        <h2 className="section-title">Clinical interests</h2>
        {interests.length > 0 && (
          <div className="composer-chips" style={{ padding: "9px 0 0" }}>
            {interests.map((interest) => (
              <span key={interest} className="badge">{interest}<button type="button" aria-label={`Remove ${interest}`} onClick={() => setInterests(interests.filter((item) => item !== interest))}><X size={13} aria-hidden="true" /></button></span>
            ))}
          </div>
        )}
        <AddItem label="Add an interest" placeholder="Hereditary cancer syndromes" disabled={interests.length >= MAX_ITEMS} onAdd={(value) => !interests.includes(value) && setInterests([...interests, value])} />
      </section>
      <section>
        <h2 className="section-title">Expertise</h2>
        <ul className="rows">
          {names.map((name) => (
            <li key={name} className="row">
              <span className="row-main row-title">{name}</span>
              <select aria-label={`Level in ${name}`} className="form-input form-select" style={{ width: "auto" }} value={nearestLevel(domains[name])} onChange={(event) => setDomains({ ...domains, [name]: Number(event.target.value) })}>
                {LEVELS.map(({ value, label }) => <option key={value} value={value}>{label}</option>)}
              </select>
              <button type="button" className="btn btn-ghost btn-icon btn-sm" aria-label={`Remove ${name}`} onClick={() => setDomains(Object.fromEntries(Object.entries(domains).filter(([key]) => key !== name)))}><X size={15} aria-hidden="true" /></button>
            </li>
          ))}
        </ul>
        <AddItem label="Add a field" placeholder="Medical oncology" disabled={names.length >= MAX_ITEMS} onAdd={(value) => !(value in domains) && setDomains({ ...domains, [value]: 0.5 })} />
      </section>
      <section>
        <h2 className="section-title" id="answer-length">Length of answers</h2>
        <div className="segmented" role="group" aria-labelledby="answer-length" style={{ marginTop: 8 }}>
          {ANSWER_LENGTHS.map(({ value, label }) => <button key={value} type="button" aria-pressed={verbosity === value} onClick={() => setVerbosity(value)}>{label}</button>)}
        </div>
      </section>
      {(update.isError || reset.isError) && <p role="alert" className="form-error">{apiErrorMessage(update.error ?? reset.error, "The profile was not saved. Try again.")}</p>}
      <div className="toolbar">
        <Button variant="primary" disabled={update.isPending} onClick={save}>{update.isPending ? "Saving" : "Save"}</Button>
        {confirming ? (
          <>
            <span>Clear everything Abby knows about you?</span>
            <Button variant="danger" size="sm" disabled={reset.isPending} onClick={() => reset.mutate()}>Clear</Button>
            <Button variant="ghost" size="sm" onClick={() => setConfirming(false)}>Keep</Button>
          </>
        ) : <Button variant="ghost" onClick={() => setConfirming(true)}>Reset profile</Button>}
        {update.isSuccess && <span role="status" className="section-note">Saved</span>}
      </div>
    </div>
  );
}

function AddItem({ label, placeholder, disabled, onAdd }: { label: string; placeholder: string; disabled: boolean; onAdd: (value: string) => void }) {
  const [value, setValue] = useState("");

  function add(event: FormEvent) {
    event.preventDefault();
    const trimmed = value.trim();
    if (!trimmed) return;
    onAdd(trimmed);
    setValue("");
  }

  return (
    <form onSubmit={add} style={{ display: "flex", gap: 8, marginTop: 10, maxWidth: 420 }}>
      <input className="form-input" aria-label={label} placeholder={placeholder} maxLength={MAX_LENGTH} disabled={disabled} value={value} onChange={(event) => setValue(event.target.value)} />
      <Button type="submit" disabled={disabled || !value.trim()}>Add</Button>
    </form>
  );
}
