import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { apiErrorMessage } from "@/lib/api-error";
import { useAuthStore } from "@/stores/authStore";
import type { User } from "../api/adminApi";
import { useSetUserActive } from "../hooks/useAdminUsers";

/** Switches sign-in on or off. The account and everything it recorded stay. */
export function AccountAccess({ user }: { user: User }) {
  const [confirming, setConfirming] = useState(false);
  const setActive = useSetUserActive();
  const isSelf = useAuthStore((state) => state.user?.id) === user.id;
  const change = (active: boolean) => setActive.mutate({ id: user.id, active }, { onSettled: () => setConfirming(false) });

  return (
    <section className="admin-drawer-section">
      <h3 className="section-title">Sign-in</h3>
      {confirming ? (
        <p className="notice notice-warning" style={{ margin: "8px 0 12px" }}>
          {user.name} will be signed out everywhere and cannot sign in until the account is activated again.
        </p>
      ) : (
        <p className="section-note" style={{ margin: "6px 0 10px" }}>
          {isSelf ? "This is your own account, so you cannot deactivate it."
            : !user.is_active ? "This account cannot sign in. Its records are kept."
              : "Deactivate the account to stop sign-in without deleting anything."}
        </p>
      )}
      {!isSelf && (
        <div className="toolbar">
          {!user.is_active && <Button size="sm" variant="primary" disabled={setActive.isPending} onClick={() => change(true)}>Activate account</Button>}
          {user.is_active && !confirming && <Button size="sm" onClick={() => setConfirming(true)}>Deactivate account</Button>}
          {user.is_active && confirming && <Button size="sm" variant="danger" disabled={setActive.isPending} onClick={() => change(false)}>Deactivate now</Button>}
          {confirming && <Button size="sm" variant="ghost" onClick={() => setConfirming(false)}>Cancel</Button>}
        </div>
      )}
      {setActive.isError && <p role="alert" className="form-error">{apiErrorMessage(setActive.error, "The account was not changed. Try again.")}</p>}
    </section>
  );
}
