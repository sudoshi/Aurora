import { useState } from "react";
import {
  Server, Globe, FileKey, Fingerprint,
  ChevronDown, ChevronUp, CheckCircle2, XCircle,
  Loader2, FlaskConical,
  type LucideIcon,
} from "lucide-react";
import { Panel } from "@/components/ui/Panel";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { isSyntheticBeta } from "@/lib/syntheticBeta";
import { useAuthProviders, useToggleAuthProvider, useUpdateAuthProvider, useTestAuthProvider } from "../hooks/useAuthProviders";
import type { AuthProviderSetting, AuthProviderType, TestResult } from "../api/adminApi";

const META: Record<AuthProviderType, {
  label: string;
  icon: LucideIcon;
  description: string;
  color: string;
}> = {
  ldap: {
    label: "LDAP / Active Directory",
    icon: Server,
    description: "Authenticate against Microsoft Active Directory or any LDAP v3 directory. Supports TLS, group sync, and attribute mapping.",
    color: "text-blue-500",
  },
  oauth2: {
    label: "OAuth 2.0",
    icon: Globe,
    description: "Delegate authentication to GitHub, Google, Microsoft, or any custom OAuth 2.0 provider.",
    color: "text-green-500",
  },
  saml2: {
    label: "SAML 2.0",
    icon: FileKey,
    description: "Enterprise SSO via a SAML 2.0 Identity Provider (Okta, Azure AD, ADFS, etc.).",
    color: "text-purple-500",
  },
  oidc: {
    label: "OpenID Connect",
    icon: Fingerprint,
    description: "Modern SSO via OIDC discovery. Supports PKCE and any standards-compliant IdP.",
    color: "text-amber-500",
  },
};

function TestResultBadge({ result }: { result: TestResult }) {
  return (
    <div
      className={`mt-3 flex items-start gap-2 rounded-md px-3 py-2 text-sm ${
        result.success
          ? "bg-green-500/10 text-green-400"
          : "bg-red-500/10 text-red-400"
      }`}
    >
      {result.success ? (
        <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
      ) : (
        <XCircle className="mt-0.5 h-4 w-4 shrink-0" />
      )}
      <div>
        <p className="font-medium">{result.success ? "Connection successful" : "Connection failed"}</p>
        <p className="mt-0.5 text-xs opacity-80">{result.message}</p>
        {result.details && (
          <pre className="mt-2 text-xs opacity-70 whitespace-pre-wrap">
            {JSON.stringify(result.details, null, 2)}
          </pre>
        )}
      </div>
    </div>
  );
}

function ProviderCard({
  provider,
  readOnly = false,
}: {
  provider: AuthProviderSetting;
  readOnly?: boolean;
}) {
  const meta = META[provider.provider_type];
  const [open, setOpen] = useState(false);
  const [testResult, setTestResult] = useState<TestResult | null>(null);
  const [saveSuccess, setSaveSuccess] = useState(false);

  const toggle = useToggleAuthProvider();
  const update = useUpdateAuthProvider();
  const test = useTestAuthProvider();

  // Generic settings form for all provider types
  const [settings, setSettings] = useState<Record<string, string>>(
    Object.fromEntries(
      Object.entries(provider.settings ?? {}).map(([k, v]) => [k, String(v ?? "")])
    ),
  );

  const handleSave = () => {
    if (readOnly) return;
    setSaveSuccess(false);
    update.mutate(
      { type: provider.provider_type, data: { settings: settings as unknown as AuthProviderSetting["settings"] } },
      { onSuccess: () => { setSaveSuccess(true); setTimeout(() => setSaveSuccess(false), 3000); } },
    );
  };

  const handleTest = () => {
    if (readOnly) return;
    setTestResult(null);
    test.mutate(provider.provider_type, { onSuccess: setTestResult });
  };

  return (
    <Panel>
      {/* Card header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className={`flex h-9 w-9 items-center justify-center rounded-lg bg-[#16163A] ${meta.color}`}>
            <meta.icon className="h-5 w-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <p className="font-medium text-[#E8ECF4]">{meta.label}</p>
              <Badge variant={provider.is_enabled ? "success" : "inactive"}>
                {provider.is_enabled ? "Enabled" : "Disabled"}
              </Badge>
            </div>
            <p className="text-xs text-[#7A8298]">{meta.description}</p>
          </div>
        </div>

        <div className="flex items-center gap-3 shrink-0 ml-4">
          {/* Enable / Disable toggle */}
          <label className={`flex items-center gap-2 ${readOnly ? "cursor-not-allowed opacity-50" : "cursor-pointer"}`}>
            <div className="relative">
              <input
                type="checkbox"
                aria-label={`Enable ${provider.display_name}`}
                className="sr-only"
                checked={provider.is_enabled}
                disabled={readOnly}
                onChange={(e) => {
                  if (readOnly) return;
                  toggle.mutate({ type: provider.provider_type, enable: e.target.checked });
                }}
              />
              <div
                className={`h-5 w-9 rounded-full transition-colors ${
                  provider.is_enabled ? "bg-[#2DD4BF]" : "bg-[#2A2A60]"
                }`}
              />
              <div
                className={`absolute left-0.5 top-0.5 h-4 w-4 rounded-full bg-white shadow transition-transform ${
                  provider.is_enabled ? "translate-x-4" : ""
                }`}
              />
            </div>
          </label>

          {/* Expand / collapse */}
          <Button variant="secondary" size="sm" onClick={() => setOpen((o) => !o)}>
            {readOnly ? "View details" : "Configure"}{" "}
            {open ? <ChevronUp className="h-3 w-3 ml-1" /> : <ChevronDown className="h-3 w-3 ml-1" />}
          </Button>
        </div>
      </div>

      {/* Collapsible config form */}
      {open && (
        <div className="border-t border-[#1C1C48] mt-4 pt-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {Object.entries(settings).map(([key, value]) => (
              <div key={key}>
                <label className="mb-1 block text-xs font-medium uppercase tracking-wider text-[#7A8298]">
                  {key.replace(/_/g, " ")}
                </label>
                <input
                  type={key.toLowerCase().includes("secret") || key.toLowerCase().includes("password") ? "password" : "text"}
                  className="w-full rounded-md border border-[#1C1C48] bg-[#10102A] px-3 py-2 text-sm text-[#E8ECF4] focus:outline-none focus:ring-2 focus:ring-[#2DD4BF] disabled:opacity-60 disabled:cursor-not-allowed"
                  value={value}
                  readOnly={readOnly}
                  disabled={readOnly}
                  onChange={(e) => {
                    if (readOnly) return;
                    setSettings((s) => ({ ...s, [key]: e.target.value }));
                  }}
                  autoComplete="off"
                />
              </div>
            ))}
          </div>

          <div className="mt-4 flex items-center gap-3">
            <Button variant="primary" size="sm" onClick={handleSave} disabled={readOnly || update.isPending}>
              {update.isPending && <Loader2 className="h-3.5 w-3.5 animate-spin mr-1" />}
              {saveSuccess ? "Saved!" : "Save Settings"}
            </Button>

            <Button
              variant="secondary"
              size="sm"
              onClick={handleTest}
              disabled={readOnly || test.isPending}
            >
              {test.isPending ? (
                <Loader2 className="h-4 w-4 animate-spin mr-1" />
              ) : (
                <FlaskConical className="h-4 w-4 mr-1" />
              )}
              Test Connection
            </Button>
          </div>

          {testResult && <TestResultBadge result={testResult} />}
        </div>
      )}
    </Panel>
  );
}

export default function AuthProvidersPage() {
  const { data: providers, isLoading } = useAuthProviders();
  const syntheticBeta = isSyntheticBeta();

  const ordered = [...(providers ?? [])].sort((a, b) => a.priority - b.priority);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-[#E8ECF4]">Authentication Providers</h1>
        <p className="mt-1 text-sm text-[#7A8298]">
          Enable one or more external identity providers for single sign-on. Sanctum
          username/password is always available as a fallback.
        </p>
      </div>

      {syntheticBeta && (
        <div
          role="note"
          className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-sm text-amber-200"
        >
          Offline synthetic beta: external identity provider configuration is read-only. Editing, enabling/disabling, and connection testing are disabled — built-in Sanctum accounts only.
        </div>
      )}

      {/* Sanctum (always-on) */}
      <Panel className="opacity-70">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#16163A] text-[#2DD4BF]">
            <Fingerprint className="h-5 w-5" />
          </div>
          <div className="flex-1">
            <div className="flex items-center gap-2">
              <p className="font-medium text-[#E8ECF4]">Username &amp; Password</p>
              <Badge variant="success">Always on</Badge>
            </div>
            <p className="text-xs text-[#7A8298]">
              Built-in Sanctum authentication -- always active.
            </p>
          </div>
        </div>
      </Panel>

      {isLoading ? (
        <p className="text-[#7A8298]">Loading providers...</p>
      ) : (
        <div className="space-y-4">
          {ordered.map((p) => (
            <ProviderCard key={p.provider_type} provider={p} readOnly={syntheticBeta} />
          ))}
        </div>
      )}
    </div>
  );
}
