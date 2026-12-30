import type { Role } from "../api/adminApi";

interface RoleChecklistProps {
  roles: Role[];
  selected: string[];
  onChange: (roles: string[]) => void;
}

export function RoleChecklist({ roles, selected, onChange }: RoleChecklistProps) {
  const toggle = (name: string) => onChange(selected.includes(name) ? selected.filter((role) => role !== name) : [...selected, name]);

  return (
    <fieldset>
      <legend className="form-label">Roles</legend>
      <div className="check-grid">
        {roles.map(({ id, name }) => (
          <label key={id} className="form-check">
            <input type="checkbox" checked={selected.includes(name)} onChange={() => toggle(name)} />{name}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
