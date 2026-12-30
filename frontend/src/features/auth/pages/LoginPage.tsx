import { useEffect, useState, type FormEvent, type MouseEvent } from "react";
import { useNavigate, Link } from "react-router-dom";
import { AlertCircle, Eye, EyeOff, KeyRound } from "lucide-react";
import { authApi } from "@/features/auth/api/authApi";
import type { AuthProviderDiscovery } from "@/features/auth/api/authApi";
import { useAuthStore } from "@/stores/authStore";
import { AxiosError } from "axios";
import AuthLayout from "@/features/auth/components/AuthLayout";
import { isSyntheticBeta } from "@/lib/syntheticBeta";

const AUTHENTIK_REDIRECT_PATH = "/api/auth/oidc/redirect";

export default function LoginPage() {
  const navigate = useNavigate();
  const setAuth = useAuthStore((s) => s.setAuth);

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [providers, setProviders] = useState<AuthProviderDiscovery | null>(null);

  useEffect(() => {
    let active = true;

    authApi.getProviders()
      .then(({ data }) => {
        if (active) {
          setProviders(data);
        }
      })
      .catch(() => {
        if (active) {
          setProviders(null);
        }
      });

    return () => {
      active = false;
    };
  }, []);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError("");
    setLoading(true);

    try {
      const { data } = await authApi.login(email, password);
      const token = data.token ?? data.access_token;
      if (!token) {
        throw new Error("Missing authentication token.");
      }
      setAuth(token, data.user);
      navigate("/");
    } catch (err) {
      if (err instanceof AxiosError) {
        setError(
          err.response?.data?.message ?? "Invalid credentials. Please try again.",
        );
      } else {
        setError("An unexpected error occurred.");
      }
    } finally {
      setLoading(false);
    }
  };

  const authentikRedirectPath = providers?.oidc_redirect_path || AUTHENTIK_REDIRECT_PATH;
  const authentikUnavailable = providers?.oidc_enabled === false;

  const handleSsoLogin = (event: MouseEvent<HTMLAnchorElement>) => {
    if (providers?.oidc_enabled === false) {
      event.preventDefault();
      setError("Authentik login is not enabled for this environment.");
    }
  };

  return (
    <AuthLayout>
      <div className="auth-card-head">
        <p className="auth-kicker">Workspace access</p>
        <h1 className="page-title">Sign in</h1>
        <p className="page-subtitle auth-intro">Use your Aurora account.</p>
      </div>

      <form onSubmit={handleSubmit}>
        {error && (
          <p role="alert" className="notice notice-critical">
            <AlertCircle size={16} aria-hidden="true" />
            <span>{error}</span>
          </p>
        )}

        <div className="form-group">
          <label htmlFor="email" className="form-label">Email</label>
          <input
            id="email"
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
          <label htmlFor="password" className="form-label">Password</label>
          <div className="auth-password-wrap">
            <input
              id="password"
              type={showPassword ? "text" : "password"}
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="current-password"
              disabled={loading}
              className="form-input"
            />
            <button
              type="button"
              className="auth-password-toggle"
              onClick={() => setShowPassword((prev) => !prev)}
              aria-label={showPassword ? "Hide characters" : "Reveal characters"}
              aria-controls="password"
              aria-pressed={showPassword}
              disabled={loading}
            >
              {showPassword ? (
                <EyeOff size={16} aria-hidden="true" />
              ) : (
                <Eye size={16} aria-hidden="true" />
              )}
            </button>
          </div>
        </div>

        <button type="submit" disabled={loading} className="btn btn-primary btn-lg auth-wide">
          {loading ? "Signing in" : "Sign in"}
        </button>
      </form>

      <div className="auth-divider">
        <span>or</span>
      </div>
      <a
        className="btn btn-secondary btn-lg auth-wide"
        href={authentikRedirectPath}
        role="button"
        aria-disabled={authentikUnavailable}
        onClick={handleSsoLogin}
      >
        <KeyRound size={17} aria-hidden="true" />
        <span>Login with Authentik</span>
      </a>

      {isSyntheticBeta() ? (
        <p className="auth-footer" role="note">
          Assigned test accounts only &mdash; self-registration and external email are disabled in this beta.
        </p>
      ) : (
        <p className="auth-footer">
          Don&apos;t have an account?{" "}
          <Link to="/register">Create Account</Link>
        </p>
      )}
    </AuthLayout>
  );
}
