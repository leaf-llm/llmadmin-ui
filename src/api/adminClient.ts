import { getApiBaseUrl } from './config';
import i18n from '../i18n';

export type ProviderId = string;

export const SUPPORTED_PROVIDERS: ProviderId[] = [
  'openai',
  'anthropic',
  'google-openai',
  'zhipu',
  'dashscope',
  'moonshot',
  'minimax',
  'doubao',
  'deepseek',
  'opencode',
];

export type RoutingEntry = {
  provider: ProviderId;
  model: string;
  configId: string;
  isPrimary?: boolean;
};

export type ProviderSummary = {
  provider: ProviderId;
  apiKeyMasked?: string;
  apiKeyUrl?: string;
  baseUrl?: string;
  baseUrlAnthropic?: string;
  status?: 'connected' | 'disconnected' | 'unknown';
  lastSyncedAt?: string;
  isPrimary?: boolean;
  routing?: RoutingEntry[];
  remark?: string;
  configCount: number;
  configId?: string;
  apiFormat?: 'openai' | 'anthropic';
};

export type ProviderUpdateRequest = {
  apiKey?: string;
  baseUrl?: string;
  baseUrlAnthropic?: string;
  setAsPrimary?: boolean;
  remark?: string;
  configId?: string;
  apiFormat?: 'openai' | 'anthropic';
};

export type UsageByModel = {
  model?: string;
  inputTokens?: number;
  outputTokens?: number;
  requests?: number;
  costUSD?: number;
};

export type UsageTotals = {
  costUSD?: number;
  inputTokens?: number;
  outputTokens?: number;
  requests?: number;
};

export type UsageResponse = {
  provider?: ProviderId;
  from?: string;
  to?: string;
  totals?: UsageTotals;
  byModel?: UsageByModel[];
};

export type MetricsResponse = {
  from: string;
  to: string;
  totals: {
    totalRequests: number;
    successCount: number;
    failureCount: number;
    inputTokens: number;
    outputTokens: number;
    cacheInputTokens: number;
  };
  daily: Array<{
    date: string;
    provider: string;
    totalRequests: number;
    successCount: number;
    failureCount: number;
    inputTokens: number;
    outputTokens: number;
    cacheInputTokens: number;
  }>;
};

const ADMIN_TOKEN_KEY = 'llmadmin_admin_token';
const LEGACY_TOKEN_KEY = 'adminToken';
const REQUEST_TIMEOUT_MS = 90000;
const MAX_RETRIES = 2;

export class AdminAuthError extends Error {
  constructor(message = 'Admin authentication required') {
    super(message);
    this.name = 'AdminAuthError';
  }
}

export function getAdminToken(): string {
  try {
    const current = sessionStorage.getItem(ADMIN_TOKEN_KEY);
    if (current !== null) return current;
    // One-time migration from the old localStorage key. We deliberately do
    // not keep using localStorage: a compromised XSS payload should not get a
    // permanent admin token.
    const legacy = localStorage.getItem(LEGACY_TOKEN_KEY);
    if (legacy) {
      sessionStorage.setItem(ADMIN_TOKEN_KEY, legacy);
      localStorage.removeItem(LEGACY_TOKEN_KEY);
      return legacy;
    }
    return '';
  } catch {
    return '';
  }
}

export function setAdminToken(token: string): void {
  try {
    sessionStorage.setItem(ADMIN_TOKEN_KEY, token);
  } catch {
    // ignore storage failures (private mode)
  }
}

export function clearAdminToken(): void {
  try {
    sessionStorage.removeItem(ADMIN_TOKEN_KEY);
    localStorage.removeItem(LEGACY_TOKEN_KEY);
  } catch {
    // ignore
  }
}

export function hasAdminToken(): boolean {
  return getAdminToken().length > 0;
}

function notifyUnauthorized(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('llmadmin:unauthorized'));
  }
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function adminFetch<T>(
  path: string,
  options?: RequestInit
): Promise<T> {
  const baseUrl = getApiBaseUrl();
  const url = baseUrl + path;

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options?.headers instanceof Headers
      ? Object.fromEntries(options.headers.entries())
      : (options?.headers as Record<string, string> | undefined) ?? {}),
  };

  const token = getAdminToken();
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const method = (options?.method || 'GET').toUpperCase();
  // Include PUT so config/mode saves also survive a Render cold start or a
  // transient network reset; all admin PUT endpoints are idempotent.
  const retryable = method === 'GET' || method === 'HEAD' || method === 'PUT';

  for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

    try {
      const res = await fetch(url, {
        ...options,
        signal: controller.signal,
        headers,
      });
      clearTimeout(timeout);

      let payload: any = null;
      try {
        payload = await res.json();
      } catch {
        // ignore non-json responses
      }

      if (res.status === 401) {
        clearAdminToken();
        notifyUnauthorized();
        throw new AdminAuthError(
          payload?.message || 'Admin token is invalid or expired'
        );
      }

      if (!res.ok) {
        const msg =
          payload?.message ||
          payload?.error?.message ||
          payload?.error ||
          payload?.status ||
          `HTTP ${res.status}`;
        const error: any = new Error(msg);
        error.status = res.status;
        error.code = payload?.code;
        if (
          retryable &&
          attempt < MAX_RETRIES &&
          [408, 502, 503, 504].includes(res.status) &&
          payload?.code !== 'admin_token_not_configured' &&
          payload?.code !== 'gateway_key_not_configured'
        ) {
          await sleep(1000 * (attempt + 1));
          continue;
        }
        throw error;
      }

      return payload as T;
    } catch (err: any) {
      clearTimeout(timeout);
      if (err instanceof AdminAuthError) throw err;
      if ((err.name === 'AbortError' || err instanceof TypeError) && retryable) {
        if (attempt < MAX_RETRIES) {
          await sleep(1000 * (attempt + 1));
          continue;
        }
        throw new Error(i18n.t('common.backendNotResponding'));
      }
      throw err;
    }
  }

  throw new Error(i18n.t('common.maxRetriesExceeded'));
}

export async function getProviders(category?: string): Promise<{
  providers: ProviderSummary[];
}> {
  const qs = category ? `?category=${encodeURIComponent(category)}` : '';
  return adminFetch<{ providers: ProviderSummary[] }>(`/admin/providers${qs}`);
}

export async function updateProvider(
  category: string,
  provider: ProviderId,
  req: ProviderUpdateRequest
): Promise<{ ok: boolean; provider?: ProviderSummary }> {
  const qs = `?category=${encodeURIComponent(category)}`;
  return adminFetch<{ ok: boolean; provider?: ProviderSummary }>(
    `/admin/providers/${encodeURIComponent(provider)}${qs}`,
    {
      method: 'PUT',
      body: JSON.stringify(req),
    }
  );
}

export async function getUsage(params: {
  provider?: ProviderId;
  from: string;
  to: string;
}): Promise<UsageResponse> {
  const sp = new URLSearchParams();
  sp.set('from', params.from);
  sp.set('to', params.to);
  if (params.provider && params.provider !== 'all') {
    sp.set('provider', params.provider);
  }
  const qs = sp.toString();
  return adminFetch<UsageResponse>(`/admin/usage${qs ? `?${qs}` : ''}`, {
    method: 'GET',
  });
}

export async function getMetrics(params: {
  from: string;
  to: string;
}): Promise<MetricsResponse> {
  const sp = new URLSearchParams();
  sp.set('from', params.from);
  sp.set('to', params.to);
  const qs = sp.toString();
  return adminFetch<MetricsResponse>(`/admin/metrics${qs ? `?${qs}` : ''}`);
}

export type UserConfig = Record<string, unknown> | null;

export type AdminTokenSettings = {
  ok?: boolean;
  configured: boolean;
  source: 'config' | 'env' | 'none';
  masked?: string;
  token: string;
  version?: string;
};

export async function getAdminTokenSettings(): Promise<AdminTokenSettings> {
  return adminFetch<AdminTokenSettings>('/admin/admin-token');
}

export async function updateAdminTokenSetting(
  token: string
): Promise<AdminTokenSettings> {
  return adminFetch<AdminTokenSettings>('/admin/admin-token', {
    method: 'PUT',
    body: JSON.stringify({ token }),
  });
}

export type GatewayKeySettings = {
  ok?: boolean;
  configured: boolean;
  source: 'config' | 'env' | 'none';
  masked?: string;
  token: string;
  version?: string;
};

export async function getGatewayKeySettings(): Promise<GatewayKeySettings> {
  return adminFetch<GatewayKeySettings>('/admin/gateway-key');
}

export async function updateGatewayKeySetting(
  token: string
): Promise<GatewayKeySettings> {
  return adminFetch<GatewayKeySettings>('/admin/gateway-key', {
    method: 'PUT',
    body: JSON.stringify({ token }),
  });
}

export type ServerPortOverride = {
  port: number;
  source: 'cli' | 'env';
};

export type ServerSettings = {
  ok?: boolean;
  port: number;
  defaultPort: number;
  override: ServerPortOverride | null;
  restartRequired?: boolean;
  version?: string;
};

export async function getServerSettings(): Promise<ServerSettings> {
  return adminFetch<ServerSettings>('/admin/server');
}

export async function updateServerPort(port: number): Promise<ServerSettings> {
  return adminFetch<ServerSettings>('/admin/server', {
    method: 'PUT',
    body: JSON.stringify({ port }),
  });
}

export type UiGatewayConfig = {
  providers?: Record<string, unknown[]>;
  text?: {
    routing?: unknown[];
    userConfig?: unknown;
    smartRouting?: unknown;
    activePlan?: string;
    plans?: Record<
      string,
      { routing?: unknown[]; userConfig?: unknown; smartRouting?: unknown }
    >;
    [key: string]: unknown;
  };
  [key: string]: unknown;
};

export async function getConfig(): Promise<{
  ok: boolean;
  existed?: boolean;
  config: UiGatewayConfig;
  unified?: Record<string, unknown>;
  version?: string;
}> {
  return adminFetch<{
    ok: boolean;
    existed?: boolean;
    config: UiGatewayConfig;
    unified?: Record<string, unknown>;
    version?: string;
  }>(`/admin/config`);
}

export async function syncConfig(gateway: UiGatewayConfig): Promise<{
  ok: boolean;
  config?: UiGatewayConfig;
}> {
  return adminFetch<{ ok: boolean; config?: UiGatewayConfig }>(
    `/admin/config`,
    {
      method: 'PUT',
      body: JSON.stringify(gateway),
    }
  );
}

export async function deleteConfig(
  category?: string
): Promise<{ ok: boolean }> {
  const qs = category ? `?category=${encodeURIComponent(category)}` : '';
  return adminFetch<{ ok: boolean }>(`/admin/config${qs}`, {
    method: 'DELETE',
  });
}

export async function getRouting(category?: string): Promise<{
  routing: RoutingEntry[];
}> {
  const qs = category ? `?category=${encodeURIComponent(category)}` : '';
  return adminFetch<{ routing: RoutingEntry[] }>(`/admin/routing${qs}`);
}

export async function addRoutingModel(
  category: string,
  provider: ProviderId,
  model: string,
  configId: string,
  isPrimary?: boolean
): Promise<{ ok: boolean; routing: RoutingEntry[] }> {
  const qs = `?category=${encodeURIComponent(category)}`;
  return adminFetch<{ ok: boolean; routing: RoutingEntry[] }>(
    `/admin/routing/${encodeURIComponent(provider)}/${encodeURIComponent(model)}${qs}`,
    {
      method: 'POST',
      body: JSON.stringify({ configId, isPrimary }),
    }
  );
}

export async function updateRoutingPrimary(
  category: string,
  provider: ProviderId,
  model: string,
  configId: string,
  isPrimary: boolean
): Promise<{ ok: boolean; routing: RoutingEntry[] }> {
  const qs = `?category=${encodeURIComponent(category)}`;
  return adminFetch<{ ok: boolean; routing: RoutingEntry[] }>(
    `/admin/routing/${encodeURIComponent(provider)}/${encodeURIComponent(model)}${qs}`,
    {
      method: 'PUT',
      body: JSON.stringify({ configId, isPrimary }),
    }
  );
}

export async function removeRoutingModel(
  category: string,
  provider: ProviderId,
  model: string,
  configId?: string
): Promise<{ ok: boolean; routing: RoutingEntry[] }> {
  const sp = new URLSearchParams();
  sp.set('category', category);
  if (configId) sp.set('configId', configId);
  return adminFetch<{ ok: boolean; routing: RoutingEntry[] }>(
    `/admin/routing/${encodeURIComponent(provider)}/${encodeURIComponent(model)}?${sp.toString()}`,
    { method: 'DELETE' }
  );
}

export async function moveRoutingEntry(
  category: string,
  provider: ProviderId,
  model: string,
  configId: string,
  direction: 'up' | 'down'
): Promise<{ ok: boolean; routing: RoutingEntry[] }> {
  const sp = new URLSearchParams();
  sp.set('category', category);
  sp.set('configId', configId);
  sp.set('direction', direction);
  return adminFetch<{ ok: boolean; routing: RoutingEntry[] }>(
    `/admin/routing/${encodeURIComponent(provider)}/${encodeURIComponent(model)}/move?${sp.toString()}`,
    { method: 'PUT' }
  );
}

export type ProviderModelsResponse = {
  object?: string;
  data?: Array<{
    id?: string;
    object?: string;
    created?: number;
    owned_by?: string;
  }>;
};

export async function getProviderModels(
  provider: ProviderId,
  configId: string
): Promise<ProviderModelsResponse> {
  const sp = new URLSearchParams();
  sp.set('provider', provider);
  sp.set('configId', configId);
  return adminFetch<ProviderModelsResponse>(
    `/admin/provider-models?${sp.toString()}`
  );
}

export async function deleteProviderConfig(
  category: string,
  provider: ProviderId,
  configId: string
): Promise<{ ok: boolean }> {
  const qs = `?category=${encodeURIComponent(category)}`;
  return adminFetch<{ ok: boolean }>(
    `/admin/providers/${encodeURIComponent(provider)}/config/${encodeURIComponent(configId)}${qs}`,
    { method: 'DELETE' }
  );
}

export type TestConnectivityResponse = {
  ok: boolean;
  message?: string;
  openai?: { ok: boolean; message?: string };
  anthropic?: { ok: boolean; message?: string };
};

export async function testProviderConnectivity(
  provider: ProviderId,
  params: { apiKey?: string; baseUrl?: string; baseUrlAnthropic?: string; configId?: string }
): Promise<TestConnectivityResponse> {
  return adminFetch<TestConnectivityResponse>(
    `/admin/providers/${encodeURIComponent(provider)}/test-connectivity`,
    {
      method: 'POST',
      body: JSON.stringify(params),
    }
  );
}

// ---------------------------------------------------------------------------
// Plugin API types & functions
// ---------------------------------------------------------------------------

export type PluginFunctionSummary = {
  id: string;
  name: string;
  type: 'guardrail' | 'transformer';
  description: string;
  supportedHooks: string[];
};

export type PluginSummary = {
  id: string;
  manifestId: string;
  description: string;
  type: 'guardrail' | 'transformer';
  enabled: boolean;
  credentialsRequired: boolean;
  hasCredentials: boolean;
  credentialsSchema: Record<string, unknown> | null;
  functions: PluginFunctionSummary[];
  presets: Array<{
    id: string;
    name: string;
    description: string;
    i18nKey: string;
    eventType: 'beforeRequestHook' | 'afterRequestHook';
    deny: boolean;
    enabled: boolean;
  }> | null;
};

export type PluginsResponse = {
  plugins: PluginSummary[];
};

export async function getPlugins(): Promise<PluginsResponse> {
  return adminFetch<PluginsResponse>('/admin/plugins');
}

export async function setPluginEnabled(
  id: string,
  enabled: boolean,
): Promise<{ ok: boolean; rebuildRequired?: boolean }> {
  return adminFetch<{ ok: boolean; rebuildRequired?: boolean }>(
    `/admin/plugins/${encodeURIComponent(id)}/enabled`,
    { method: 'PUT', body: JSON.stringify({ enabled }) },
  );
}

export async function setPluginCredentials(
  id: string,
  credentials: Record<string, string>,
): Promise<{ ok: boolean }> {
  return adminFetch<{ ok: boolean }>(
    `/admin/plugins/${encodeURIComponent(id)}/credentials`,
    { method: 'PUT', body: JSON.stringify({ credentials }) },
  );
}

// ---------------------------------------------------------------------------
// Preset security bundles (scoped under the default plugin)
// ---------------------------------------------------------------------------

export async function setPluginPresetEnabled(
  pluginId: string,
  presetId: string,
  enabled: boolean,
): Promise<{ ok: boolean; defaultPluginEnabled: boolean }> {
  return adminFetch<{ ok: boolean; defaultPluginEnabled: boolean }>(
    `/admin/plugins/${encodeURIComponent(pluginId)}/presets/${encodeURIComponent(presetId)}`,
    { method: 'PUT', body: JSON.stringify({ enabled }) },
  );
}

