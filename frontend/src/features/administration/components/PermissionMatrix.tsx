import { Fragment, useState } from "react";
import { Button } from "@/components/ui/Button";
import { apiErrorMessage } from "@/lib/api-error";
import { humanize } from "@/lib/dates";
import type { PermissionsByDomain, Role } from "../api/adminApi";
import { useUpdateRole } from "../hooks/useAdminRoles";
import { MixedCheckbox } from "./MixedCheckbox";

/** The server keeps every permission on this role and refuses changes to it. */
const FIXED_ROLE = "super-admin";

/** Role id → the permission names it holds. */
type Grants = Record<number, string[]>;

const savedGrants = (role: Role) => (role.permissions ?? []).map(({ name }) => name);
const sameSet = (a: string[], b: string[]) => a.length === b.length && a.every((name) => b.includes(name));

export function PermissionMatrix({ roles, permissionsByDomain }: { roles: Role[]; permissionsByDomain: PermissionsByDomain }) {
  const update = useUpdateRole();
  const [edits, setEdits] = useState<Grants>({});
  const [error, setError] = useState<string | null>(null);
  const editable = roles.filter(({ name }) => name !== FIXED_ROLE);
  const domains = Object.entries(permissionsByDomain).sort(([a], [b]) => a.localeCompare(b));
  const everything = domains.flatMap(([, permissions]) => permissions.map(({ name }) => name));
  const grantsOf = (role: Role) => edits[role.id] ?? savedGrants(role);
  const changed = editable.filter((role) => !sameSet(grantsOf(role), savedGrants(role)));

  /** Grants or removes the named permissions on each of the roles. */
  function assign(targets: Role[], names: string[], grant: boolean) {
    setError(null);
    setEdits((current) => ({
      ...current,
      ...Object.fromEntries(targets.map((role) => {
        const rest = (current[role.id] ?? savedGrants(role)).filter((name) => !names.includes(name));
        return [role.id, grant ? [...rest, ...names] : rest];
      })),
    }));
  }

  async function save() {
    setError(null);
    for (const role of changed) {
      try {
        await update.mutateAsync({ id: role.id, data: { permissions: grantsOf(role) } });
      } catch (cause) {
        setError(`${role.name}: ${apiErrorMessage(cause, "the permissions were not saved. Try again.")}`);
        return;
      }
    }
    setEdits({});
  }

  const box = (label: string, targets: Role[], names: string[]) => {
    const held = targets.flatMap((role) => names.map((name) => grantsOf(role).includes(name)));
    const all = held.length > 0 && held.every(Boolean);
    return <MixedCheckbox label={label} checked={all} mixed={!all && held.some(Boolean)} onChange={() => assign(targets, names, !all)} />;
  };

  return (
    <div className="panel panel-flush">
      <div className="table-wrap" tabIndex={0} role="region" aria-label="Permissions by role">
        <table className="data-table matrix">
          <thead>
            <tr>
              <th scope="col">Permission</th>
              <th scope="col">All roles</th>
              {editable.map((role) => <th key={role.id} scope="col">{role.name}</th>)}
            </tr>
          </thead>
          <tbody>
            <tr>
              <th scope="row">Everything</th>
              <td>{box("Every permission for all roles", editable, everything)}</td>
              {editable.map((role) => <td key={role.id}>{box(`Every permission for ${role.name}`, [role], everything)}</td>)}
            </tr>
            {domains.map(([domain, permissions]) => (
              <Fragment key={domain}>
                <tr className="matrix-domain"><th scope="colgroup" colSpan={editable.length + 2}>{humanize(domain)}</th></tr>
                {permissions.map(({ name }) => (
                  <tr key={name}>
                    <th scope="row" className="mono">{name}</th>
                    <td>{box(`${name} for all roles`, editable, [name])}</td>
                    {editable.map((role) => <td key={role.id}>{box(`${name} for ${role.name}`, [role], [name])}</td>)}
                  </tr>
                ))}
              </Fragment>
            ))}
          </tbody>
        </table>
      </div>
      <div className={changed.length > 0 ? "pagination admin-matrix-bar is-dirty" : "pagination admin-matrix-bar"}>
        <span>{changed.length === 0 ? "super-admin always holds every permission." : `Unsaved changes to ${changed.map(({ name }) => name).join(", ")}`}</span>
        <span className="toolbar">
          {changed.length > 0 && <Button size="sm" variant="ghost" disabled={update.isPending} onClick={() => setEdits({})}>Discard</Button>}
          <Button size="sm" variant="primary" disabled={changed.length === 0 || update.isPending} onClick={() => void save()}>{update.isPending ? "Saving" : "Save changes"}</Button>
        </span>
      </div>
      {error && <p role="alert" className="form-error admin-matrix-error">{error}</p>}
    </div>
  );
}
