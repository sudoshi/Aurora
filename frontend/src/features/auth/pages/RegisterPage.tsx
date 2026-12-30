import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { AlertCircle, CheckCircle2, ShieldAlert } from "lucide-react";
import { authApi } from "@/features/auth/api/authApi";
import { AxiosError } from "axios";
import AuthLayout from "@/features/auth/components/AuthLayout";
import { isSyntheticBeta } from "@/lib/syntheticBeta";

export default function RegisterPage() {
  const syntheticBeta = isSyntheticBeta();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [error, setError] = useState("");
  const [success, setSuccess] = useState(false);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (syntheticBeta) {
      return;
    }
    setError("");
    setSuccess(false);
    setLoading(true);

    try {
      await authApi.register(name, email, phone || undefined);
      setSuccess(true);
    } catch (err) {
      if (err instanceof AxiosError) {
        setError(
          err.response?.data?.message ?? "Registration failed. Please try again.",
        );
      } else {
        setError("An unexpected error occurred.");
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthLayout>
      <div className="auth-card-head">
        <p className="auth-kicker">
          {syntheticBeta ? "Beta access policy" : "Account registration"}
        </p>
        <h1 className="page-title">{syntheticBeta ? "Assigned test accounts only" : "Create account"}</h1>
        <p className="page-subtitle auth-intro">
          {syntheticBeta
            ? "Self-registration is disabled in this synthetic beta"
            : "A temporary password is sent to your email address."}
        </p>
      </div>

      {syntheticBeta ? (
        <div>
          <div role="note" className="notice notice-warning">
            <ShieldAlert size={16} aria-hidden="true" />
            <span>
              New account requests are disabled in this isolated synthetic beta.
              External email delivery is turned off&mdash;sign in with your assigned
              test account credentials instead.
            </span>
          </div>
          <p className="auth-footer">
            <Link to="/login">Return to Sign In</Link>
          </p>
        </div>
      ) : success ? (
        <>
          <p role="status" className="notice notice-info">
            <CheckCircle2 size={16} aria-hidden="true" />
            <span>Check your email for a temporary password</span>
          </p>
          <p className="auth-footer">
            <Link to="/login">Back to Login</Link>
          </p>
        </>
      ) : (
        <form onSubmit={handleSubmit}>
          {error && (
            <p role="alert" className="notice notice-critical">
              <AlertCircle size={16} aria-hidden="true" />
              <span>{error}</span>
            </p>
          )}

          <div className="form-group">
            <label htmlFor="name" className="form-label">Full Name</label>
            <input
              id="name"
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              autoComplete="name"
              disabled={loading}
              className="form-input"
              placeholder="Your full name"
            />
          </div>

          <div className="form-group">
            <label htmlFor="reg-email" className="form-label">Email</label>
            <input
              id="reg-email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              autoComplete="email"
              disabled={loading}
              className="form-input"
              placeholder="you@example.com"
            />
          </div>

          <div className="form-group">
            <label htmlFor="phone" className="form-label">
              Phone <span className="section-note">(optional)</span>
            </label>
            <input
              id="phone"
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              autoComplete="tel"
              disabled={loading}
              className="form-input"
            />
          </div>

          <button type="submit" disabled={loading} className="btn btn-primary btn-lg auth-wide">
            {loading ? "Creating account" : "Create account"}
          </button>

          <p className="auth-footer">
            Already have an account?{" "}
            <Link to="/login">Back to Login</Link>
          </p>
        </form>
      )}
    </AuthLayout>
  );
}
