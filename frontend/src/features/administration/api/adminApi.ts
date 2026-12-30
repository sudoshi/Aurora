import apiClient from "@/lib/api-client";

// ── Types ────────────────────────────────────────────────────────────────────

export interface User {
  id: number;
  name: string;
  email: string;
  phone: string | null;
  avatar: string | null;
  must_change_password: boolean;
  is_active: boolean;
  last_active_at: string | null;
  roles: Array<string | { id: number; name: string }>;
  permissions?: Array<{ id: number; name: string }>;
  all_permissions?: string[];
  created_at: string;
  updated_at: string;
}

export interface Role {
  id: number;
  name: string;
  guard_name: string;
  users_count?: number;
  permissions?: Array<{ id: number; name: string; guard_name: string }>;
  created_at: string;
  updated_at: string;
}

export interface AuthProviderSetting {
  provider_type: AuthProviderType;
  display_name: string;
  is_enabled: boolean;
  priority: number;
  settings: Record<string, unknown>;
  created_at: string;
  updated_at: string;
}

export type AuthProviderType = "ldap" | "oauth2" | "saml2" | "oidc";

export interface AiProviderSetting {
  provider_type: string;
  display_name: string;
  model: string;
  is_enabled: boolean;
  is_active: boolean;
  settings: Record<string, unknown>;
  created_at: string;
  updated_at: string;
}

export interface SystemHealth {
  services: SystemHealthService[];
  checked_at: string;
}

export interface SystemHealthService {
  key: string;
  name: string;
  status: "healthy" | "degraded" | "down" | "unknown";
  message: string;
  details?: Record<string, unknown>;
}

// ── Users ─────────────────────────────────────────────────────────────────────

export interface PaginatedUsers {
  data: User[];
  current_page: number;
  last_page: number;
  per_page: number;
  total: number;
}

export interface UserFilters {
  search?: string;
  role?: string;
  page?: number;
  per_page?: number;
  sort_by?: string;
  sort_dir?: "asc" | "desc";
}

function normalizeRoleNames(
  roles: unknown,
): string[] {
  if (!Array.isArray(roles)) return [];
  return roles
    .map((r) => {
      if (typeof r === "string") return r;
      if (r && typeof r === "object" && "name" in r && typeof (r as { name: unknown }).name === "string") {
        return (r as { name: string }).name;
      }
      return null;
    })
    .filter((name): name is string => Boolean(name));
}

function normalizeUser(payload: unknown): User {
  const envelope = payload as { data?: unknown };
  const raw = (
    envelope &&
    typeof envelope === "object" &&
    "data" in envelope &&
    envelope.data &&
    typeof envelope.data === "object" &&
    !Array.isArray(envelope.data)
      ? envelope.data
      : payload
  ) as User;

  return {
    ...raw,
    roles: normalizeRoleNames(raw?.roles),
  };
}

export const fetchUsers = (filters: UserFilters = {}) =>
  apiClient
    .get<{
      data?: User[];
      meta?: { total?: number; page?: number; current_page?: number; per_page?: number; last_page?: number };
      current_page?: number;
      last_page?: number;
      per_page?: number;
      total?: number;
    }>("/admin/users", { params: filters })
    .then((r) => {
      const payload = r.data;
      const items = Array.isArray(payload?.data)
        ? payload.data.map((u) => normalizeUser(u))
        : [];
      return {
        data: items,
        current_page:
          payload?.meta?.current_page ??
          payload?.meta?.page ??
          payload?.current_page ??
          1,
        last_page: payload?.meta?.last_page ?? payload?.last_page ?? 1,
        per_page:
          payload?.meta?.per_page ??
          payload?.per_page ??
          filters.per_page ??
          25,
        total: payload?.meta?.total ?? payload?.total ?? items.length,
      } satisfies PaginatedUsers;
    });

export const fetchUser = (id: number) =>
  apiClient.get<User | { data: User }>(`/admin/users/${id}`).then((r) => normalizeUser(r.data));

export const createUser = (data: {
  name: string;
  email: string;
  password?: string;
  send_temp_password?: boolean;
  roles: string[];
}) => {
  const payload = {
    ...data,
    send_temp_password:
      data.send_temp_password ?? (data.password ? false : true),
  };
  return apiClient
    .post<User | { data: User }>("/admin/users", payload)
    .then((r) => normalizeUser(r.data));
};

export const updateUser = (
  id: number,
  data: Partial<{ name: string; email: string; password: string; roles: string[] }>,
) =>
  apiClient
    .put<User | { data: User }>(`/admin/users/${id}`, data)
    .then((r) => normalizeUser(r.data));

export const deleteUser = (id: number) =>
  apiClient.delete(`/admin/users/${id}`);

export const setUserActive = (id: number, active: boolean) =>
  apiClient
    .put<User | { data: User }>(`/admin/users/${id}/active`, { is_active: active })
    .then((r) => normalizeUser(r.data));

export const syncUserRoles = (id: number, roles: string[]) =>
  apiClient
    .put<User | { data: User }>(`/admin/users/${id}/roles`, { roles })
    .then((r) => normalizeUser(r.data));

export const fetchAvailableRoles = () =>
  apiClient.get<Role[] | { data: Role[] }>("/admin/users/roles").then((r) => {
    const payload = r.data;
    if (Array.isArray(payload)) return payload;
    if (payload && typeof payload === "object" && Array.isArray(payload.data)) {
      return payload.data;
    }
    return [];
  });

// ── Roles & Permissions ───────────────────────────────────────────────────────

export type PermissionsByDomain = Record<string, Array<{ id: number; name: string; guard_name: string }>>;

export const fetchRoles = () =>
  apiClient.get<Role[]>("/admin/roles").then((r) => r.data);

export const fetchPermissions = () =>
  apiClient.get<PermissionsByDomain>("/admin/roles/permissions").then((r) => r.data);

export const createRole = (data: { name: string; permissions: string[] }) =>
  apiClient.post<Role>("/admin/roles", data).then((r) => r.data);

export const updateRole = (
  id: number,
  data: Partial<{ name: string; permissions: string[] }>,
) => apiClient.put<Role>(`/admin/roles/${id}`, data).then((r) => r.data);

export const deleteRole = (id: number) =>
  apiClient.delete(`/admin/roles/${id}`);

// ── Auth Providers ────────────────────────────────────────────────────────────

export interface TestResult {
  success: boolean;
  message: string;
  details?: Record<string, unknown>;
}

export const fetchAuthProviders = () =>
  apiClient.get<AuthProviderSetting[]>("/admin/auth-providers").then((r) => r.data);

export const updateAuthProvider = (type: string, data: Partial<AuthProviderSetting>) =>
  apiClient.put<AuthProviderSetting>(`/admin/auth-providers/${type}`, data).then((r) => r.data);

export const enableAuthProvider = (type: string) =>
  apiClient.post<AuthProviderSetting>(`/admin/auth-providers/${type}/enable`).then((r) => r.data);

export const disableAuthProvider = (type: string) =>
  apiClient.post<AuthProviderSetting>(`/admin/auth-providers/${type}/disable`).then((r) => r.data);

export const testAuthProvider = (type: string) =>
  apiClient.post<TestResult>(`/admin/auth-providers/${type}/test`).then((r) => r.data);

// ── AI Providers ──────────────────────────────────────────────────────────────

export const fetchAiProviders = () =>
  apiClient.get<AiProviderSetting[]>("/admin/ai-providers").then((r) => r.data);

export interface AiUsage {
  provider: string | null;
  model?: string;
  requests?: number;
  tokens?: number;
  request_limit?: number;
  token_limit?: number;
}

/** Today's model use, counted by the AI service. */
export const fetchAiUsage = () => apiClient.get<AiUsage>("/ai/usage").then((r) => r.data);

export const updateAiProvider = (
  type: string,
  data: Partial<Pick<AiProviderSetting, "display_name" | "model"> & { settings: Record<string, string> }>,
) => apiClient.put<AiProviderSetting>(`/admin/ai-providers/${type}`, data).then((r) => r.data);

export const activateAiProvider = (type: string) =>
  apiClient.post<AiProviderSetting>(`/admin/ai-providers/${type}/activate`).then((r) => r.data);

export const enableAiProvider = (type: string) =>
  apiClient.post<AiProviderSetting>(`/admin/ai-providers/${type}/enable`).then((r) => r.data);

export const disableAiProvider = (type: string) =>
  apiClient.post<AiProviderSetting>(`/admin/ai-providers/${type}/disable`).then((r) => r.data);

export const testAiProvider = (type: string) =>
  apiClient.post<TestResult>(`/admin/ai-providers/${type}/test`).then((r) => r.data);

// ── System Health ─────────────────────────────────────────────────────────────

export const fetchSystemHealth = () =>
  apiClient.get<SystemHealth>("/admin/system-health").then((r) => r.data);

export interface ServiceDetail {
  service: SystemHealthService;
  metrics: Record<string, unknown>;
  checked_at: string;
}

export const fetchServiceDetail = (key: string) =>
  apiClient.get<ServiceDetail>(`/admin/system-health/${key}`).then((r) => r.data);

// ── User Audit Log ─────────────────────────────────────────────────────────────

export interface UserAuditEntry {
  id: number;
  user_id: number | null;
  user_name: string | null;
  user_email: string | null;
  action: string;
  feature: string | null;
  ip_address: string | null;
  user_agent: string | null;
  metadata: Record<string, string> | null;
  occurred_at: string;
}

export interface PaginatedAuditLog {
  data: UserAuditEntry[];
  meta: { total: number; per_page: number; current_page: number; last_page: number };
}

export interface AuditSummary {
  logins_today: number;
  active_users_week: number;
  top_features: Array<{ feature: string; count: number }>;
  recent_logins: UserAuditEntry[];
}

export interface AuditFilters {
  user_id?: number;
  action?: string;
  feature?: string;
  date_from?: string;
  date_to?: string;
  page?: number;
  per_page?: number;
}

export const fetchAuditLog = (filters: AuditFilters = {}) =>
  apiClient.get<PaginatedAuditLog>("/admin/user-audit", { params: filters }).then((r) => r.data);

export const fetchAuditSummary = () =>
  apiClient.get<AuditSummary>("/admin/user-audit/summary").then((r) => r.data);

export const fetchUserAuditLog = (userId: number, params?: { per_page?: number; page?: number }) =>
  apiClient.get<PaginatedAuditLog>(`/admin/users/${userId}/audit`, { params }).then((r) => r.data);

// ── Application settings ─────────────────────────────────────────────────────

export interface AppSettings {
  default_sql_dialect: string;
  available_dialects: Array<{ value: string; label: string }>;
  updated_at: string | null;
}

export const fetchAppSettings = () =>
  apiClient.get<{ data: AppSettings }>("/app-settings").then((r) => r.data.data);

export const updateAppSettings = (data: Pick<AppSettings, "default_sql_dialect">) =>
  apiClient.patch<{ data: AppSettings }>("/app-settings", data).then((r) => r.data.data);

// ── Discovery ────────────────────────────────────────────────────────────────

/** GA4GH Beacon v2 "info" response, the parts shown here. */
export interface BeaconInfo {
  id?: string;
  name?: string;
  apiVersion?: string;
  environment?: string;
  description?: string;
  welcomeUrl?: string;
  organization?: { id?: string; name?: string };
}

/** Null when Beacon is off: every Beacon address then answers 404. */
export const fetchBeaconInfo = async (): Promise<BeaconInfo | null> => {
  const { status, data } = await apiClient.get<{ response?: BeaconInfo } & BeaconInfo>("/beacon/info", {
    validateStatus: (code) => (code >= 200 && code < 300) || code === 404,
  });
  return status === 404 ? null : (data.response ?? data);
};
