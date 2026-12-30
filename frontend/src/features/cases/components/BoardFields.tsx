import type { BoardTemplateField } from "../types/case";
import { boardFields, type BoardValues } from "./boardValues";

/** Values are recorded as typed; nothing here scores or interprets them. */
export function BoardFields({ idPrefix, schema, values, onChange }: {
  idPrefix: string; schema: BoardTemplateField[]; values: BoardValues; onChange: (values: BoardValues) => void;
}) {
  return (
    <div className="form-grid">
      {boardFields(schema, values).map((field) => {
        const id = `${idPrefix}-${field.key}`;
        const value = values[field.key] ?? "";
        const options = field.options ?? [];
        const set = (next: string) => onChange({ ...values, [field.key]: next });
        return (
          <div className="form-group" key={field.key}>
            <label className="form-label" htmlFor={id}>{field.label}{field.required && " (required)"}</label>
            {field.type === "select" || options.length > 0 ? (
              <select id={id} className="form-input form-select" required={field.required} value={value} onChange={(e) => set(e.target.value)}>
                <option value="">Not entered</option>
                {value && !options.includes(value) && <option value={value}>{value}</option>}
                {options.map((option) => <option key={option} value={option}>{option}</option>)}
              </select>
            ) : (
              <input id={id} className="form-input" required={field.required} value={value} onChange={(e) => set(e.target.value)}
                {...(field.type === "number" ? { type: "number", step: "any", inputMode: "decimal" as const } : { type: "text" })} />
            )}
          </div>
        );
      })}
    </div>
  );
}
