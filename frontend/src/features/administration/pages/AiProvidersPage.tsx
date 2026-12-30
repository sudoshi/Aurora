import { useState, type FormEvent } from "react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { QueryErrorState } from "@/components/ui/QueryErrorState";
import { apiErrorMessage } from "@/lib/api-error";
import { isAiConnected, isSyntheticBeta } from "@/lib/syntheticBeta";
import type { AiProviderSetting } from "../api/adminApi";
import { ProviderCard, TestOutcome } from "../components/ProviderCard";
import { SecretField } from "../components/SecretField";
import { useActivateAiProvider, useAiProviders, useAiUsage, useTestAiProvider, useToggleAiProvider, useUpdateAiProvider } from "../hooks/useAiProviders";

/** Where each provider processes what Abby sends it. */
const REGIONS: Record<string, string> = {
  ollama: "Runs on your own server",
  anthropic: "United States",
  openai: "United States",
  gemini: "United States",
  mistral: "European Union",
  deepseek: "China",
  qwen: "China",
  moonshot: "China",
};

const LOCAL_PROVIDER = "ollama";

export default function AiProvidersPage() {
  const { data: providers, isLoading, isError, isFetching, refetch } = useAiProviders();
  const readOnly = isSyntheticBeta();

  return (
    <div className="page">
      <header className="page-header">
        <div>
          <h1 className="page-title">AI providers</h1>
          <p className="page-subtitle">The model behind Abby. One provider is active at a time, and keys are stored encrypted.</p>
        </div>
      </header>
      {readOnly && isAiConnected() && <BetaConnection />}
      {readOnly && !isAiConnected() && <p role="note" className="notice notice-warning settings-beta-banner" style={{ marginBottom: 16 }}>Offline synthetic beta: these settings are read-only, and nothing is sent to an outside model.</p>}
      {isError && <QueryErrorState message="The AI providers did not load." onRetry={() => void refetch()} isRetrying={isFetching} />}
      {isLoading && <div className="skeleton skeleton-card" />}
      {providers?.length === 0 && !(readOnly && isAiConnected()) && (
        <div className="empty-state">
          <p className="empty-title">No AI provider is set up</p>
          <p className="empty-message">Providers are added when Aurora is installed. Once there is one, its model, key and connection test appear here.</p>
        </div>
      )}
      <ul className="provider-list">
        {providers?.map((provider) => <AiProvider key={provider.provider_type} provider={provider} readOnly={readOnly} />)}
      </ul>
    </div>
  );
}

/** The synthetic beta takes its key from the server settings, not from the cards below. */
function BetaConnection() {
  const { data: usage, isError } = useAiUsage(true);
  return (
    <section className="panel admin-connected-panel" aria-label="Connected model">
      <h2 className="section-title">{usage?.model ? `Connected to Google Gemini, ${usage.model}` : "Connected to Google Gemini"}</h2>
      <p className="section-note">The key is kept in the server settings. The saved providers below are read-only here and have no effect.</p>
      {isError && <p role="alert" className="form-error">Today's use could not be loaded.</p>}
      {usage?.request_limit !== undefined && (
        <p className="admin-usage-well">
          <span className="num">{usage.requests?.toLocaleString()}</span> of <span className="num">{usage.request_limit.toLocaleString()}</span> requests and{" "}
          <span className="num">{usage.tokens?.toLocaleString()}</span> of <span className="num">{usage.token_limit?.toLocaleString()}</span> tokens used today. Abby stops for the day at either limit.
        </p>
      )}
    </section>
  );
}

function AiProvider({ provider, readOnly }: { provider: AiProviderSetting; readOnly: boolean }) {
  const { provider_type: type, display_name: name, is_active: active } = provider;
  const local = type === LOCAL_PROVIDER;
  const update = useUpdateAiProvider();
  const activate = useActivateAiProvider();
  const toggle = useToggleAiProvider();
  const test = useTestAiProvider();
  const [model, setModel] = useState(provider.model ?? "");
  const [apiKey, setApiKey] = useState("");
  const [baseUrl, setBaseUrl] = useState(typeof provider.settings?.base_url === "string" ? provider.settings.base_url : "");
  const error = update.error ?? activate.error ?? toggle.error ?? test.error;

  function save(event: FormEvent) {
    event.preventDefault();
    const settings: Record<string, string> = local ? { base_url: baseUrl.trim() } : apiKey ? { api_key: apiKey } : {};
    update.mutate({ type, data: { model: model.trim(), settings } }, { onSuccess: () => setApiKey("") });
  }

  return (
    <ProviderCard
      name={name}
      enabled={provider.is_enabled}
      active={active}
      readOnly={readOnly}
      startOpen={active}
      onToggle={(enabled) => toggle.mutate({ type, enabled })}
      meta={<>{active && <Badge variant="success">Active</Badge>} {REGIONS[type] ?? "Region not listed"}{provider.model && `, ${provider.model}`}</>}
    >
      <form onSubmit={save}>
        <div className="form-grid">
          <div className="form-group">
            <label className="form-label" htmlFor={`${type}-model`}>Model</label>
            <input id={`${type}-model`} aria-label={`${name} model`} className="form-input" disabled={readOnly} value={model} onChange={(event) => setModel(event.target.value)} />
          </div>
          {local ? (
            <div className="form-group">
              <label className="form-label" htmlFor={`${type}-url`}>Server address</label>
              <input id={`${type}-url`} aria-label={`${name} server address`} type="url" placeholder="http://localhost:11434" className="form-input" disabled={readOnly} value={baseUrl} onChange={(event) => setBaseUrl(event.target.value)} />
            </div>
          ) : (
            <SecretField id={`${type}-key`} label="API key" noun="key" accessibleName={`${name} API key`} stored={Boolean(provider.settings?.api_key)} disabled={readOnly} value={apiKey} onChange={setApiKey} />
          )}
        </div>
        {error && <p role="alert" className="form-error">{apiErrorMessage(error, "The change was not saved. Try again.")}</p>}
        <div className="toolbar">
          <Button type="submit" size="sm" variant="primary" disabled={readOnly || update.isPending || !model.trim()}>{update.isPending ? "Saving" : "Save settings"}</Button>
          <Button size="sm" disabled={readOnly || test.isPending} onClick={() => test.mutate(type)}>{test.isPending ? "Testing" : "Test connection"}</Button>
          <Button size="sm" disabled={readOnly || active || activate.isPending} onClick={() => activate.mutate(type)}>{active ? "Currently active" : "Make active"}</Button>
          {update.isSuccess && <span role="status" className="settings-saved">Saved</span>}
        </div>
        {test.data && <TestOutcome result={test.data} />}
      </form>
    </ProviderCard>
  );
}
