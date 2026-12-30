import { useState } from "react";
import { Link } from "react-router-dom";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Drawer } from "@/components/ui/Drawer";
import { QueryErrorState } from "@/components/ui/QueryErrorState";
import { apiErrorMessage } from "@/lib/api-error";
import { formatDate, formatDateTime } from "@/lib/dates";
import type { Role, User } from "../api/adminApi";
import { actionLabel, featureLabel } from "../auditLabels";
import { useSyncUserRoles, useUser } from "../hooks/useAdminUsers";
import { useUserAuditLog } from "../hooks/useUserAudit";
import { AccountAccess } from "./AccountAccess";
import { RoleChecklist } from "./RoleChecklist";

interface UserDrawerProps {
  user: User;
  roles: Role[];
  onClose: () => void;
}

const roleNames = (user: User) => user.roles.map((role) => (typeof role === "string" ? role : role.name));

export function UserDrawer({ user, roles, onClose }: UserDrawerProps) {
  const detail = useUser(user.id);
  const isActive = (detail.data ?? user).is_active;
  return (
    <Drawer open onClose={onClose} title={user.name}>
      <div className="stack">
        <div className="admin-well">
          <dl className="definition">
            <dt>Email</dt><dd>{user.email}</dd>
            <dt>Account</dt><dd>{isActive ? "Active" : <Badge variant="warning">Inactive, cannot sign in</Badge>}</dd>
            <dt>Password</dt><dd>{user.must_change_password ? "Must be changed at next sign-in" : "Set by the user"}</dd>
            <dt>Joined</dt><dd>{formatDate(user.created_at)}</dd>
            <dt>Last active</dt><dd>{user.last_active_at ? formatDateTime(user.last_active_at) : "Never"}</dd>
          </dl>
        </div>
        {detail.isError
          ? <QueryErrorState compact message="The roles did not load." onRetry={() => void detail.refetch()} />
          : detail.data
            ? <RoleEditor key={detail.data.updated_at} user={detail.data} roles={roles} />
            : <div className="skeleton skeleton-card" />}
        {detail.data && <AccountAccess user={detail.data} />}
        <RecentActivity userId={user.id} />
      </div>
    </Drawer>
  );
}

function RoleEditor({ user, roles }: { user: User; roles: Role[] }) {
  const sync = useSyncUserRoles();
  const saved = roleNames(user);
  const [selected, setSelected] = useState(saved);
  const changed = selected.length !== saved.length || selected.some((role) => !saved.includes(role));
  const permissions = user.all_permissions ?? [];

  return (
    <section>
      <RoleChecklist roles={roles} selected={selected} onChange={(next) => { sync.reset(); setSelected(next); }} />
      {sync.isError && <p role="alert" className="form-error">{apiErrorMessage(sync.error, "The roles were not saved. Try again.")}</p>}
      <div className="toolbar" style={{ marginTop: 10 }}>
        <Button size="sm" variant="primary" disabled={!changed || sync.isPending} onClick={() => sync.mutate({ id: user.id, roles: selected })}>{sync.isPending ? "Saving" : "Save roles"}</Button>
        {sync.isSuccess && !changed && <span role="status" className="settings-saved">Saved</span>}
      </div>
      <p className="admin-perm-summary">
        {permissions.length > 0 ? `Permissions from these roles: ${permissions.join(", ")}` : "These roles carry no named permissions."}
      </p>
    </section>
  );
}

function RecentActivity({ userId }: { userId: number }) {
  const { data, isLoading, isError, refetch } = useUserAuditLog(userId, { per_page: 10 });
  return (
    <section className="admin-drawer-section">
      <div className="section-head">
        <h3 className="section-title">Recent activity</h3>
        <Link className="link" to={`/admin/user-audit?user=${userId}`}>Full audit log</Link>
      </div>
      {isLoading && <div className="skeleton skeleton-card" />}
      {isError && <QueryErrorState compact message="The activity did not load." onRetry={() => void refetch()} />}
      {data && data.data.length === 0 && <p className="section-note">Nothing recorded for this person.</p>}
      <ul className="rows">
        {data?.data.map(({ id, action, feature, occurred_at }) => (
          <li key={id} className="row">
            <span className="row-main">{actionLabel(action)}{feature && <span className="row-meta">{featureLabel(feature)}</span>}</span>
            <time className="section-note" dateTime={occurred_at}>{formatDateTime(occurred_at)}</time>
          </li>
        ))}
      </ul>
    </section>
  );
}
