import { useState } from "react";
import { X } from "lucide-react";
import { isSyntheticBeta } from "@/lib/syntheticBeta";
import { useCreateUser, useUpdateUser } from "../hooks/useAdminUsers";
import type { User, Role } from "../api/adminApi";

interface Props {
  user: User | null;
  roles: Role[];
  onClose: () => void;
}

function extractAdminError(err: unknown): string {
  const maybe = err as {
    response?: {
      data?: {
        message?: string;
        errors?: Record<string, string[]>;
      };
    };
    message?: string;
  };
  const fieldErrors = maybe.response?.data?.errors;
  if (fieldErrors) {
    const first = Object.values(fieldErrors).flat()[0];
    if (first) return first;
  }
  return maybe.response?.data?.message ?? maybe.message ?? "An error occurred.";
}

export function UserModal({ user, roles, onClose }: Props) {
  const isEdit = user !== null;
  const syntheticBeta = isSyntheticBeta();
  const createUser = useCreateUser();
  const updateUser = useUpdateUser();

  // Normalize roles to string[] defensively (handles both string[] and object[])
  const initialRoles = (user?.roles ?? []).map((r) =>
    typeof r === "string" ? r : r.name,
  );

  const [form, setForm] = useState({
    name: user?.name ?? "",
    email: user?.email ?? "",
    password: "",
    roles: initialRoles,
  });
  const [error, setError] = useState<string | null>(null);

  const set = (field: string, value: unknown) =>
    setForm((f) => ({ ...f, [field]: value }));

  const toggleRole = (roleName: string) =>
    set(
      "roles",
      form.roles.includes(roleName)
        ? form.roles.filter((r) => r !== roleName)
        : [...form.roles, roleName],
    );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const opts = {
      onSuccess: onClose,
      onError: (err: unknown) => {
        setError(extractAdminError(err));
      },
    };

    if (isEdit) {
      updateUser.mutate(
        {
          id: user.id,
          data: {
            name: form.name,
            email: form.email,
            roles: form.roles,
            ...(form.password ? { password: form.password } : {}),
          },
        },
        opts,
      );
    } else {
      if (!form.password) {
        setError("Password is required.");
        return;
      }
      createUser.mutate(
        {
          name: form.name,
          email: form.email,
          password: form.password,
          send_temp_password: false,
          roles: form.roles,
        },
        opts,
      );
    }
  };

  const isPending = createUser.isPending || updateUser.isPending;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="admin-user-modal-title"
    >
      {/* Backdrop */}
      <div
        className="absolute inset-0 bg-black/60 backdrop-blur-sm"
        onClick={onClose}
      />

      {/* Panel */}
      <div className="relative z-10 w-full max-w-lg rounded-xl border border-[#1C1C48] bg-[#16163A] shadow-xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#1C1C48] px-6 py-4">
          <h2 id="admin-user-modal-title" className="text-base font-semibold text-[#E8ECF4]">
            {isEdit ? "Edit User" : "New User"}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close user modal"
            className="flex h-7 w-7 items-center justify-center rounded-md text-[var(--text-muted)] transition-colors hover:bg-[#222256] hover:text-[#7A8298]"
          >
            <X size={16} aria-hidden="true" />
          </button>
        </div>

        {/* Body */}
        <form id="admin-user-form" onSubmit={handleSubmit} className="space-y-5 px-6 py-5">
          {error && (
            <div
              role="alert"
              className="rounded-lg border border-[var(--critical-border)] bg-[var(--critical-bg)] px-3 py-2 text-sm text-[var(--critical-light)]"
            >
              {error}
            </div>
          )}

          {syntheticBeta && (
            <div
              role="note"
              className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-200"
            >
              {isEdit
                ? "Synthetic beta cannot send email. Any password update is assigned directly by the operator and shared out of band."
                : "Synthetic beta cannot send email. The operator assigns the initial password directly and shares it out of band; the new user must change this password on first login."}
            </div>
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            {/* Name */}
            <label className="block">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                Full Name
              </span>
              <input
                required
                value={form.name}
                onChange={(e) => set("name", e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-[#1C1C48] bg-[#10102A] px-3 py-2 text-sm text-[#E8ECF4] placeholder:text-[var(--text-ghost)] focus:border-[#2DD4BF] focus:outline-none focus:ring-1 focus:ring-[#2DD4BF]/40 transition-colors"
              />
            </label>

            {/* Email */}
            <label className="block">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                Email
              </span>
              <input
                type="email"
                required
                value={form.email}
                onChange={(e) => set("email", e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-[#1C1C48] bg-[#10102A] px-3 py-2 text-sm text-[#E8ECF4] font-['IBM_Plex_Mono',monospace] placeholder:text-[var(--text-ghost)] focus:border-[#2DD4BF] focus:outline-none focus:ring-1 focus:ring-[#2DD4BF]/40 transition-colors"
              />
            </label>
          </div>

          {/* Password */}
          <label className="block">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              Password{" "}
              {isEdit && (
                <span className="normal-case font-normal text-[#7A8298]">
                  (leave blank to keep current)
                </span>
              )}
            </span>
            <input
              type="password"
              required={!isEdit}
              placeholder={isEdit ? "--------" : "Min 8 chars, mixed case + number"}
              value={form.password}
              onChange={(e) => set("password", e.target.value)}
              className="mt-1.5 w-full rounded-lg border border-[#1C1C48] bg-[#10102A] px-3 py-2 text-sm text-[#E8ECF4] placeholder:text-[var(--text-ghost)] focus:border-[#2DD4BF] focus:outline-none focus:ring-1 focus:ring-[#2DD4BF]/40 transition-colors"
            />
          </label>

          {/* Roles */}
          <div>
            <span className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              Roles
            </span>
            <div className="mt-2 grid grid-cols-2 gap-2">
              {roles.map((r) => {
                const checked = form.roles.includes(r.name);
                return (
                  <label
                    key={r.id}
                    className={[
                      "flex cursor-pointer items-center gap-2.5 rounded-lg border px-3 py-2 transition-colors",
                      checked
                        ? "border-[#2DD4BF]/30 bg-[#2DD4BF]/5"
                        : "border-[#1C1C48] bg-[#10102A] hover:border-[#222256]",
                    ].join(" ")}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleRole(r.name)}
                      className="h-3.5 w-3.5 shrink-0 rounded border-[#2A2A60] accent-[#2DD4BF]"
                    />
                    <span
                      className="text-xs font-medium"
                      style={{ color: checked ? "#2DD4BF" : "#7A8298" }}
                    >
                      {r.name}
                    </span>
                  </label>
                );
              })}
            </div>
          </div>
        </form>

        {/* Footer */}
        <div className="flex justify-end gap-3 border-t border-[#1C1C48] px-6 py-4">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-[#222256] bg-[#10102A] px-4 py-2 text-sm text-[#7A8298] transition-colors hover:border-[#2A2A60] hover:text-[#B4BAC8]"
          >
            Cancel
          </button>
          <button
            type="submit"
            form="admin-user-form"
            disabled={isPending}
            className="rounded-lg bg-[#2DD4BF] px-4 py-2 text-sm font-semibold text-[#0A0A18] transition-colors hover:bg-[#25B8A5] disabled:opacity-50"
          >
            {isPending ? "Saving..." : isEdit ? "Save Changes" : "Create User"}
          </button>
        </div>
      </div>
    </div>
  );
}
