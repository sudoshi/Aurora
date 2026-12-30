import { useDeferredValue, useState } from "react";
import { ArrowDown, ArrowUp, Pencil, Plus, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { QueryErrorState } from "@/components/ui/QueryErrorState";
import { apiErrorMessage } from "@/lib/api-error";
import { formatDate, formatDateTime } from "@/lib/dates";
import type { User, UserFilters } from "../api/adminApi";
import { Pager } from "../components/Pager";
import { UserDrawer } from "../components/UserDrawer";
import { UserModal } from "../components/UserModal";
import { useAvailableRoles, useDeleteUser, useUsers } from "../hooks/useAdminUsers";

const COLUMNS = [
  { key: "name", label: "Name" },
  { key: "email", label: "Email" },
  { key: "last_active_at", label: "Last active" },
  { key: "created_at", label: "Joined" },
];

/** Undefined: closed. Null: a new account. */
type Editing = User | null | undefined;

export default function UsersPage() {
  const [filters, setFilters] = useState<UserFilters>({ page: 1, per_page: 20, sort_by: "name", sort_dir: "asc" });
  const [search, setSearch] = useState("");
  const [editing, setEditing] = useState<Editing>();
  const [viewing, setViewing] = useState<User | null>(null);
  const [deleting, setDeleting] = useState<User | null>(null);
  const term = useDeferredValue(search.trim());
  const { data, isLoading, isError, isFetching, refetch } = useUsers({ ...filters, search: term || undefined });
  const { data: roles = [] } = useAvailableRoles();
  const users = data?.data ?? [];

  const sort = (key: string) => setFilters((current) => ({ ...current, page: 1, sort_by: key, sort_dir: current.sort_by === key && current.sort_dir === "asc" ? "desc" : "asc" }));

  return (
    <div className="page">
      <header className="page-header">
        <div>
          <h1 className="page-title">Users</h1>
          <p className="page-subtitle">{data ? `${data.total} ${data.total === 1 ? "account" : "accounts"}` : "Accounts and the roles they hold"}</p>
        </div>
        <div className="page-actions"><Button variant="primary" onClick={() => setEditing(null)}><Plus size={16} aria-hidden="true" />New user</Button></div>
      </header>

      <div className="panel admin-filter-bar">
        <div className="toolbar">
          <input type="search" aria-label="Search users by name or email" placeholder="Name or email" className="form-input admin-filter-search" value={search} onChange={(event) => { setSearch(event.target.value); setFilters((current) => ({ ...current, page: 1 })); }} />
          <select aria-label="Filter users by role" className="form-input form-select filter-select" value={filters.role ?? ""} onChange={(event) => setFilters((current) => ({ ...current, page: 1, role: event.target.value || undefined }))}>
            <option value="">All roles</option>
            {roles.map(({ id, name }) => <option key={id} value={name}>{name}</option>)}
          </select>
        </div>
      </div>

      {isError ? <QueryErrorState message="The users did not load." onRetry={() => void refetch()} isRetrying={isFetching} /> : (
        <div className="panel panel-flush">
          <div className="table-wrap" tabIndex={0} role="region" aria-label="Accounts">
            <table className="data-table">
              <thead>
                <tr>
                  {COLUMNS.map(({ key, label }) => {
                    const active = filters.sort_by === key;
                    const Arrow = filters.sort_dir === "asc" ? ArrowUp : ArrowDown;
                    return (
                      <th key={key} aria-sort={active ? (filters.sort_dir === "asc" ? "ascending" : "descending") : "none"}>
                        <button type="button" className="sort-button" data-active={active || undefined} onClick={() => sort(key)}>{label}{active && <Arrow size={13} aria-hidden="true" />}</button>
                      </th>
                    );
                  })}
                  <th>Roles</th>
                  <th><span className="sr-only">Actions</span></th>
                </tr>
              </thead>
              <tbody>
                {isLoading && <tr><td colSpan={6}><div className="skeleton skeleton-text" /></td></tr>}
                {data && users.length === 0 && <tr><td colSpan={6} className="table-empty">No account matches this search.</td></tr>}
                {users.map((user) => (
                  <tr key={user.id}>
                    <td className="strong nowrap">
                      <button type="button" className="link" onClick={() => setViewing(user)}>{user.name}</button>
                      {!user.is_active && <> <Badge variant="warning">Inactive</Badge></>}
                    </td>
                    <td>{user.email}</td>
                    <td>{user.last_active_at ? formatDateTime(user.last_active_at) : "Never"}</td>
                    <td>{formatDate(user.created_at)}</td>
                    <td><RoleSummary user={user} /></td>
                    <td className="right">
                      <span className="row-actions">
                        <button type="button" className="btn btn-ghost btn-icon btn-sm" aria-label={`Edit ${user.name}`} onClick={() => setEditing(user)}><Pencil size={15} aria-hidden="true" /></button>
                        <button type="button" className="btn btn-ghost btn-icon btn-sm" aria-label={`Delete ${user.name}`} onClick={() => setDeleting(user)}><Trash2 size={15} aria-hidden="true" /></button>
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {data && <Pager page={data.current_page} lastPage={data.last_page} total={data.total} noun="users" onChange={(page) => setFilters((current) => ({ ...current, page }))} />}
        </div>
      )}

      {editing !== undefined && <UserModal user={editing} roles={roles} onClose={() => setEditing(undefined)} />}
      {viewing && <UserDrawer user={viewing} roles={roles} onClose={() => setViewing(null)} />}
      {deleting && <DeleteUserModal user={deleting} onClose={() => setDeleting(null)} />}
    </div>
  );
}

const SHOWN_ROLES = 2;

function RoleSummary({ user }: { user: User }) {
  const names = user.roles.map((role) => (typeof role === "string" ? role : role.name));
  if (names.length === 0) return <>None</>;
  return <span title={names.join(", ")}>{names.slice(0, SHOWN_ROLES).join(", ")}{names.length > SHOWN_ROLES && ` and ${names.length - SHOWN_ROLES} more`}</span>;
}

function DeleteUserModal({ user, onClose }: { user: User; onClose: () => void }) {
  const remove = useDeleteUser();
  return (
    <Modal
      open
      size="sm"
      onClose={onClose}
      title="Delete this account?"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button variant="danger" disabled={remove.isPending} onClick={() => remove.mutate(user.id, { onSuccess: onClose })}>{remove.isPending ? "Deleting" : "Delete"}</Button>
        </>
      }
    >
      <p>{user.name} ({user.email}) is removed for good and signed out everywhere. This cannot be undone.</p>
      {remove.isError && <p role="alert" className="form-error">{apiErrorMessage(remove.error, "The account was not deleted. Try again.")}</p>}
    </Modal>
  );
}
