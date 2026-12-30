import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { apiErrorMessage } from "@/lib/api-error";
import { isSyntheticBeta } from "@/lib/syntheticBeta";
import type { Role, User } from "../api/adminApi";
import { useCreateUser, useUpdateUser } from "../hooks/useAdminUsers";
import { RoleChecklist } from "./RoleChecklist";

interface UserModalProps {
  user: User | null;
  roles: Role[];
  onClose: () => void;
}

export function UserModal({ user, roles, onClose }: UserModalProps) {
  const createUser = useCreateUser();
  const updateUser = useUpdateUser();
  const [form, setForm] = useState({
    name: user?.name ?? "",
    email: user?.email ?? "",
    password: "",
    roles: (user?.roles ?? []).map((role) => (typeof role === "string" ? role : role.name)),
  });
  const pending = createUser.isPending || updateUser.isPending;
  const error = createUser.error ?? updateUser.error;

  function save(event: FormEvent) {
    event.preventDefault();
    const { password, ...account } = form;
    if (user) {
      updateUser.mutate({ id: user.id, data: { ...account, ...(password ? { password } : {}) } }, { onSuccess: onClose });
    } else {
      createUser.mutate({ ...account, password, send_temp_password: false }, { onSuccess: onClose });
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={user ? "Edit user" : "New user"}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button type="submit" form="admin-user-form" variant="primary" disabled={pending}>
            {pending ? "Saving" : user ? "Save changes" : "Create user"}
          </Button>
        </>
      }
    >
      <form id="admin-user-form" onSubmit={save}>
        {error && <p role="alert" className="notice notice-critical">{apiErrorMessage(error, "The account was not saved. Try again.")}</p>}
        <div className="form-grid">
          <div className="form-group">
            <label className="form-label" htmlFor="user-name">Full name</label>
            <input id="user-name" className="form-input" required value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} />
          </div>
          <div className="form-group">
            <label className="form-label" htmlFor="user-email">Email</label>
            <input id="user-email" type="email" className="form-input" required value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} />
          </div>
        </div>
        <div className="form-group">
          <label className="form-label" htmlFor="user-password">{user ? "New password" : "Password"}</label>
          <input id="user-password" type="password" autoComplete="new-password" className="form-input" required={!user} value={form.password} aria-describedby="user-password-help" onChange={(event) => setForm({ ...form, password: event.target.value })} />
          <p id="user-password-help" className="form-helper">
            {user && "Leave empty to keep the current one. "}At least 8 characters, with upper and lower case letters and a number.
          </p>
        </div>
        {isSyntheticBeta() && (
          <p role="note" className="notice" style={{ marginBottom: 14 }}>
            {user
              ? "Synthetic beta cannot send email. Any password update is assigned directly by the operator and shared out of band."
              : "Synthetic beta cannot send email. The operator assigns the initial password directly and shares it out of band; the new user must change this password on first login."}
          </p>
        )}
        <RoleChecklist roles={roles} selected={form.roles} onChange={(next) => setForm({ ...form, roles: next })} />
      </form>
    </Modal>
  );
}
