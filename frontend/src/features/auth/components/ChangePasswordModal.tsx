import { useEffect, useRef, useState, type FormEvent } from "react";
import { AlertCircle, Eye, EyeOff } from "lucide-react";
import { authApi } from "@/features/auth/api/authApi";
import { useAuthStore } from "@/stores/authStore";
import { AxiosError } from "axios";
import { AuroraMark } from "./AuroraMark";
import "../styles/auth.css";

const FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

export default function ChangePasswordModal() {
  const setAuth = useAuthStore((s) => s.setAuth);
  const dialogRef = useRef<HTMLDivElement>(null);
  const currentPasswordRef = useRef<HTMLInputElement>(null);

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  // Forced password-change dialog: focus first input, lock scroll, and trap Tab focus
  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    currentPasswordRef.current?.focus();

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Tab" || !dialogRef.current) return;
      const focusables = Array.from(
        dialogRef.current.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR),
      );
      if (focusables.length === 0) return;
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      if (e.shiftKey) {
        if (document.activeElement === first || document.activeElement === dialogRef.current) {
          e.preventDefault();
          last.focus();
        }
      } else if (document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };

    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      document.body.style.overflow = prevOverflow;
    };
  }, []);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError("");

    if (newPassword.length < 8) {
      setError("New password must be at least 8 characters.");
      return;
    }

    if (newPassword !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }

    setLoading(true);

    try {
      const { data } = await authApi.changePassword(
        currentPassword,
        newPassword,
        confirmPassword,
      );
      setAuth(data.token ?? data.access_token, data.user);
    } catch (err) {
      if (err instanceof AxiosError) {
        setError(
          err.response?.data?.message ?? "Failed to change password.",
        );
      } else {
        setError("An unexpected error occurred.");
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="modal-backdrop auth-lock">
      <div
        ref={dialogRef}
        className="modal modal-sm auth-modal-card"
        role="dialog"
        aria-modal="true"
        aria-labelledby="change-password-title"
        aria-describedby="change-password-description"
        tabIndex={-1}
      >
        <form className="modal-body" onSubmit={handleSubmit}>
          <div className="auth-modal-head">
            <AuroraMark />
            <div>
              <p className="auth-kicker">Account security</p>
              <h2 id="change-password-title" className="page-title">Change your password</h2>
            </div>
          </div>
          <p id="change-password-description" className="page-subtitle auth-intro">
            You must change your temporary password before continuing.
          </p>
          {error && (
            <p role="alert" className="notice notice-critical">
              <AlertCircle size={16} aria-hidden="true" />
              <span>{error}</span>
            </p>
          )}

          <div className="form-group">
            <label htmlFor="current-password" className="form-label">Current Password</label>
            <div className="auth-password-wrap">
              <input
                ref={currentPasswordRef}
                id="current-password"
                type={showCurrent ? "text" : "password"}
                required
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                autoComplete="current-password"
                disabled={loading}
                className="form-input"
              />
              <button
                type="button"
                className="auth-password-toggle"
                onClick={() => setShowCurrent((prev) => !prev)}
                aria-label={showCurrent ? "Hide current entry" : "Reveal current entry"}
                aria-controls="current-password"
                aria-pressed={showCurrent}
                disabled={loading}
              >
                {showCurrent ? <EyeOff size={16} aria-hidden="true" /> : <Eye size={16} aria-hidden="true" />}
              </button>
            </div>
          </div>

          <div className="form-group">
            <label htmlFor="new-password" className="form-label">New Password</label>
            <div className="auth-password-wrap">
              <input
                id="new-password"
                type={showNew ? "text" : "password"}
                required
                minLength={8}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                autoComplete="new-password"
                aria-describedby="new-password-help"
                disabled={loading}
                className="form-input"
              />
              <button
                type="button"
                className="auth-password-toggle"
                onClick={() => setShowNew((prev) => !prev)}
                aria-label={showNew ? "Hide new entry" : "Reveal new entry"}
                aria-controls="new-password"
                aria-pressed={showNew}
                disabled={loading}
              >
                {showNew ? <EyeOff size={16} aria-hidden="true" /> : <Eye size={16} aria-hidden="true" />}
              </button>
            </div>
            <p id="new-password-help" className="form-helper">At least 8 characters.</p>
          </div>

          <div className="form-group">
            <label htmlFor="confirm-password" className="form-label">Confirm New Password</label>
            <div className="auth-password-wrap">
              <input
                id="confirm-password"
                type={showConfirm ? "text" : "password"}
                required
                minLength={8}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                autoComplete="new-password"
                disabled={loading}
                className="form-input"
              />
              <button
                type="button"
                className="auth-password-toggle"
                onClick={() => setShowConfirm((prev) => !prev)}
                aria-label={showConfirm ? "Hide confirmation entry" : "Reveal confirmation entry"}
                aria-controls="confirm-password"
                aria-pressed={showConfirm}
                disabled={loading}
              >
                {showConfirm ? <EyeOff size={16} aria-hidden="true" /> : <Eye size={16} aria-hidden="true" />}
              </button>
            </div>
          </div>

          <button type="submit" disabled={loading} className="btn btn-primary btn-lg auth-wide">
            {loading ? "Changing password" : "Change password"}
          </button>
        </form>
      </div>
    </div>
  );
}
