interface SecretFieldProps {
  id: string;
  label: string;
  noun: string;
  accessibleName?: string;
  /** The API never returns the secret, only whether there is one. */
  stored: boolean;
  disabled: boolean;
  value: string;
  onChange: (value: string) => void;
}

export function SecretField({ id, label, noun, accessibleName, stored, disabled, value, onChange }: SecretFieldProps) {
  return (
    <div className="form-group">
      <label className="form-label" htmlFor={id}>{label}</label>
      <input id={id} type="password" autoComplete="new-password" className="form-input" aria-label={accessibleName} aria-describedby={`${id}-help`} disabled={disabled} value={value} onChange={(event) => onChange(event.target.value)} />
      <p id={`${id}-help`} className="form-helper">{stored ? `A ${noun} is stored. Enter a new one to replace it.` : `No ${noun} is stored.`}</p>
    </div>
  );
}
