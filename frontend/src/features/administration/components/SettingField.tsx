import { isSecretKey } from "../secrets";
import { settingLabel } from "../settingLabel";
import { SecretField } from "./SecretField";

interface SettingFieldProps {
  id: string;
  name: string;
  saved: unknown;
  value: unknown;
  disabled: boolean;
  onChange: (value: unknown) => void;
}

/** An editor chosen by the stored value's type, so a list stays a list and a flag stays a flag. */
export function SettingField({ id, name, saved, value, disabled, onChange }: SettingFieldProps) {
  const label = settingLabel(name);

  if (isSecretKey(name)) {
    return <SecretField id={id} label={label} noun={name.includes("password") ? "password" : "secret"} stored={Boolean(saved)} disabled={disabled} value={value === saved ? "" : String(value ?? "")} onChange={onChange} />;
  }
  if (typeof saved === "boolean") {
    return <label className="form-check form-group"><input type="checkbox" disabled={disabled} checked={value === true} onChange={(event) => onChange(event.target.checked)} />{label}</label>;
  }
  if (saved !== null && typeof saved === "object" && !Array.isArray(saved)) {
    const entries = Object.entries(value as Record<string, unknown>);
    return (
      <>
        {entries.map(([key, item]) => (
          <TextSetting key={key} id={`${id}-${key}`} label={`${label}: ${key}`} disabled={disabled} value={String(item ?? "")} onChange={(next) => onChange({ ...(value as Record<string, unknown>), [key]: next })} />
        ))}
      </>
    );
  }
  if (Array.isArray(saved)) {
    return <TextSetting id={id} label={label} helper="Separate with commas" disabled={disabled} value={Array.isArray(value) ? value.join(", ") : String(value)} onChange={(next) => onChange(next.split(",").map((item) => item.trimStart()))} />;
  }
  if (typeof saved === "number") {
    return <TextSetting id={id} label={label} type="number" disabled={disabled} value={String(value ?? "")} onChange={(next) => onChange(next === "" ? "" : Number(next))} />;
  }
  return <TextSetting id={id} label={label} disabled={disabled} value={String(value ?? "")} onChange={onChange} />;
}

interface TextSettingProps {
  id: string;
  label: string;
  helper?: string;
  type?: "text" | "number";
  disabled: boolean;
  value: string;
  onChange: (value: string) => void;
}

function TextSetting({ id, label, helper, type = "text", disabled, value, onChange }: TextSettingProps) {
  return (
    <div className="form-group">
      <label className="form-label" htmlFor={id}>{label}</label>
      <input id={id} type={type} autoComplete="off" required={type === "number"} className="form-input" disabled={disabled} value={value} onChange={(event) => onChange(event.target.value)} />
      {helper && <p className="form-helper">{helper}</p>}
    </div>
  );
}
