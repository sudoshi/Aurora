import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { apiErrorMessage } from "@/lib/api-error";
import { humanize } from "@/lib/dates";
import type { PermissionsByDomain, Role } from "../api/adminApi";
import { useCreateRole, useUpdateRole } from "../hooks/useAdminRoles";

interface RoleModalProps {
  role: Role | null;
  nameLocked: boolean;
  permissionsByDomain: PermissionsByDomain;
  onClose: () => void;
}

export function RoleModal({ role, nameLocked, permissionsByDomain, onClose }: RoleModalProps) {
  const create = useCreateRole();
  const update = useUpdateRole();
  const [name, setName] = useState(role?.name ?? "");
  const [permissions, setPermissions] = useState((role?.permissions ?? []).map((permission) => permission.name));
  const pending = create.isPending || update.isPending;
  const error = create.error ?? update.error;

  function save(event: FormEvent) {
    event.preventDefault();
    const data = { name: name.trim(), permissions };
    if (role) update.mutate({ id: role.id, data }, { onSuccess: onClose });
    else create.mutate(data, { onSuccess: onClose });
  }

  const toggle = (permission: string) => setPermissions((current) => (current.includes(permission) ? current.filter((item) => item !== permission) : [...current, permission]));

  return (
    <Modal
      open
      onClose={onClose}
      title={role ? `Edit ${role.name}` : "New role"}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button type="submit" form="role-form" variant="primary" disabled={!name.trim() || pending}>{pending ? "Saving" : "Save role"}</Button>
        </>
      }
    >
      <form id="role-form" onSubmit={save}>
        <div className="form-group">
          <label className="form-label" htmlFor="role-name">Name</label>
          <input id="role-name" className="form-input" maxLength={100} placeholder="site_coordinator" disabled={nameLocked} value={name} onChange={(event) => setName(event.target.value)} />
          {nameLocked && <p className="form-helper">The name of a built-in role cannot change.</p>}
        </div>
        {Object.entries(permissionsByDomain).map(([domain, items]) => (
          <fieldset key={domain} className="form-group admin-fieldset-well">
            <legend className="form-label">{humanize(domain)} permissions</legend>
            <div className="check-grid">
              {items.map((item) => (
                <label key={item.name} className="form-check"><input type="checkbox" checked={permissions.includes(item.name)} onChange={() => toggle(item.name)} />{humanize(item.name.split(".").slice(1).join(" "))}</label>
              ))}
            </div>
          </fieldset>
        ))}
        {error && <p role="alert" className="form-error">{apiErrorMessage(error, "The role was not saved. Try again.")}</p>}
      </form>
    </Modal>
  );
}
