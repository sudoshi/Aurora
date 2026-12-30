import { useState } from "react";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { QueryErrorState } from "@/components/ui/QueryErrorState";
import { TabBar, TabPanel } from "@/components/ui/Tabs";
import { apiErrorMessage } from "@/lib/api-error";
import type { Role } from "../api/adminApi";
import { PermissionMatrix } from "../components/PermissionMatrix";
import { RoleModal } from "../components/RoleModal";
import { useDeleteRole, usePermissions, useRoles } from "../hooks/useAdminRoles";

/** Roles the server refuses to rename or delete (RoleController::PROTECTED). */
const BUILT_IN = [
  "super-admin", "admin", "researcher", "data-steward", "mapping-reviewer", "viewer", "department_head",
  "attending", "fellow", "resident", "nurse_coordinator", "data_analyst", "observer",
];

const TABS = [{ id: "roles", label: "Roles" }, { id: "permissions", label: "Permissions" }];

/** Undefined: closed. Null: a new role. */
type Editing = Role | null | undefined;

export default function RolesPage() {
  const roles = useRoles();
  const permissions = usePermissions();
  const [tab, setTab] = useState("roles");
  const [editing, setEditing] = useState<Editing>();
  const [deleting, setDeleting] = useState<Role | null>(null);
  const failed = roles.isError || permissions.isError;
  const retry = () => { void roles.refetch(); void permissions.refetch(); };

  return (
    <div className="page">
      <header className="page-header">
        <div>
          <h1 className="page-title">Roles and permissions</h1>
          <p className="page-subtitle">A role decides which pages a person can open and what they can change there.</p>
        </div>
        <div className="page-actions"><Button variant="primary" disabled={!permissions.data} onClick={() => setEditing(null)}><Plus size={16} aria-hidden="true" />New role</Button></div>
      </header>
      <TabBar tabs={TABS} activeTab={tab} onTabChange={setTab} />
      <div style={{ marginTop: 18 }}>
      {failed && <QueryErrorState message="The roles did not load." onRetry={retry} isRetrying={roles.isFetching} />}
      {(roles.isLoading || permissions.isLoading) && <div className="skeleton skeleton-card" />}
      {roles.data && permissions.data && (
        <>
          <TabPanel id="roles" active={tab === "roles"}><RoleTable roles={roles.data} onEdit={setEditing} onDelete={setDeleting} /></TabPanel>
          <TabPanel id="permissions" active={tab === "permissions"}><PermissionMatrix roles={roles.data} permissionsByDomain={permissions.data} /></TabPanel>
        </>
      )}
      </div>
      {editing !== undefined && permissions.data && (
        <RoleModal role={editing} nameLocked={editing !== null && BUILT_IN.includes(editing.name)} permissionsByDomain={permissions.data} onClose={() => setEditing(undefined)} />
      )}
      {deleting && <DeleteRoleModal role={deleting} onClose={() => setDeleting(null)} />}
    </div>
  );
}

function RoleTable({ roles, onEdit, onDelete }: { roles: Role[]; onEdit: (role: Role) => void; onDelete: (role: Role) => void }) {
  return (
    <div className="panel panel-flush">
      <div className="table-wrap" tabIndex={0} role="region" aria-label="Roles">
        <table className="data-table">
          <thead><tr><th>Role</th><th className="right">People</th><th>Permissions</th><th><span className="sr-only">Actions</span></th></tr></thead>
          <tbody>
            {roles.map((role) => {
              const builtIn = BUILT_IN.includes(role.name);
              return (
                <tr key={role.id}>
                  <td className="strong">{role.name}{!builtIn && <span className="row-meta">Added here</span>}</td>
                  <td className="right num">{role.users_count ?? 0}</td>
                  <td className="admin-perm-cell">{role.name === "super-admin" ? "Everything" : role.permissions?.map(({ name }) => name).join(", ") || "None"}</td>
                  <td className="right">
                    <span className="row-actions">
                      {role.name !== "super-admin" && <button type="button" className="btn btn-ghost btn-icon btn-sm" aria-label={`Edit ${role.name}`} onClick={() => onEdit(role)}><Pencil size={15} aria-hidden="true" /></button>}
                      {!builtIn && <button type="button" className="btn btn-ghost btn-icon btn-sm" aria-label={`Delete ${role.name}`} onClick={() => onDelete(role)}><Trash2 size={15} aria-hidden="true" /></button>}
                    </span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function DeleteRoleModal({ role, onClose }: { role: Role; onClose: () => void }) {
  const remove = useDeleteRole();
  const people = role.users_count ?? 0;
  return (
    <Modal
      open
      size="sm"
      onClose={onClose}
      title={`Delete ${role.name}?`}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button variant="danger" disabled={remove.isPending} onClick={() => remove.mutate(role.id, { onSuccess: onClose })}>{remove.isPending ? "Deleting" : "Delete"}</Button>
        </>
      }
    >
      <p>{people === 0 ? "Nobody holds this role." : `${people} ${people === 1 ? "person loses" : "people lose"} the access it gives.`} This cannot be undone.</p>
      {remove.isError && <p role="alert" className="form-error">{apiErrorMessage(remove.error, "The role was not deleted. Try again.")}</p>}
    </Modal>
  );
}
