import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/Button";
import { QueryErrorState } from "@/components/ui/QueryErrorState";
import { apiErrorMessage } from "@/lib/api-error";
import { isSyntheticBeta } from "@/lib/syntheticBeta";
import type { AuthProviderSetting, AuthProviderType } from "../api/adminApi";
import { ProviderCard, TestOutcome } from "../components/ProviderCard";
import { SettingField } from "../components/SettingField";
import { useAuthProviders, useTestAuthProvider, useToggleAuthProvider, useUpdateAuthProvider } from "../hooks/useAuthProviders";
import { isSecretKey } from "../secrets";

const DESCRIPTIONS: Record<AuthProviderType, string> = {
  ldap: "Checks passwords against Active Directory or another LDAP directory",
  oauth2: "Hands sign-in to an OAuth 2.0 service",
  saml2: "Hands sign-in to a SAML 2.0 identity provider",
  oidc: "Hands sign-in to an OpenID Connect provider such as Authentik",
};

/** The server can only test these two. */
const TESTABLE: AuthProviderType[] = ["ldap", "oidc"];

export default function AuthProvidersPage() {
  const { data: providers, isLoading, isError, isFetching, refetch } = useAuthProviders();
  const readOnly = isSyntheticBeta();
  const ordered = [...(providers ?? [])].sort((a, b) => a.priority - b.priority);

  return (
    <div className="page">
      <header className="page-header">
        <div>
          <h1 className="page-title">Sign-in providers</h1>
          <p className="page-subtitle">Email and password sign-in is always on. Add a provider here for single sign-on.</p>
        </div>
      </header>
      {readOnly && <p role="note" className="notice notice-warning settings-beta-banner" style={{ marginBottom: 16 }}>Offline synthetic beta: these settings are read-only, and only email and password sign-in works.</p>}
      {isError && <QueryErrorState message="The sign-in providers did not load." onRetry={() => void refetch()} isRetrying={isFetching} />}
      {isLoading && <div className="skeleton skeleton-card" />}
      <ul className="provider-list">
        {ordered.map((provider) => <AuthProvider key={provider.provider_type} provider={provider} readOnly={readOnly} />)}
      </ul>
    </div>
  );
}

function AuthProvider({ provider, readOnly }: { provider: AuthProviderSetting; readOnly: boolean }) {
  const type = provider.provider_type;
  const toggle = useToggleAuthProvider();
  const update = useUpdateAuthProvider();
  const test = useTestAuthProvider();
  const [edits, setEdits] = useState<Record<string, unknown>>({});
  const settings = provider.settings ?? {};
  const error = toggle.error ?? update.error ?? test.error;

  function save(event: FormEvent) {
    event.preventDefault();
    // An empty secret means "keep the stored one", so it is left out.
    const changes = Object.fromEntries(Object.entries(edits).filter(([key, value]) => !isSecretKey(key) || value !== ""));
    update.mutate({ type, data: { settings: changes } }, { onSuccess: () => setEdits({}) });
  }

  return (
    <ProviderCard name={provider.display_name} meta={DESCRIPTIONS[type]} enabled={provider.is_enabled} readOnly={readOnly} onToggle={(enable) => toggle.mutate({ type, enable })}>
      <form onSubmit={save}>
        <div className="form-grid">
          {Object.entries(settings).map(([key, saved]) => (
            <SettingField key={key} id={`${type}-${key}`} name={key} saved={saved} value={key in edits ? edits[key] : saved} disabled={readOnly} onChange={(value) => setEdits((current) => ({ ...current, [key]: value }))} />
          ))}
        </div>
        {error && <p role="alert" className="form-error">{apiErrorMessage(error, "The change was not saved. Try again.")}</p>}
        <div className="toolbar">
          <Button type="submit" size="sm" variant="primary" disabled={readOnly || update.isPending || Object.keys(edits).length === 0}>{update.isPending ? "Saving" : "Save settings"}</Button>
          {TESTABLE.includes(type) && <Button size="sm" disabled={readOnly || test.isPending} onClick={() => test.mutate(type)}>{test.isPending ? "Testing" : "Test connection"}</Button>}
          {update.isSuccess && Object.keys(edits).length === 0 && <span role="status" className="settings-saved">Saved</span>}
        </div>
        {test.data && <TestOutcome result={test.data} />}
      </form>
    </ProviderCard>
  );
}
