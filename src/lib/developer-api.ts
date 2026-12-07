import { useApiFetch, useApiFetchBlob } from "./api-client";

/**
 * Settings → Developers (public API PRD §7.6 UI-1 to UI-6). Session-auth calls to the main API's
 * /api/v1/developer/* routes; the public API itself (/api/public/v1) is only ever called with an API key.
 */

/** Where the docs and the API live (PRD DOC-1, PAPI-002). */
export const PUBLIC_API_BASE_URL = "https://www.skoutai.io/api/public/v1";
export const PUBLIC_API_DOCS_URL = "https://www.skoutai.io/docs/api";
/** The API terms / acceptable use policy the Owner accepts (ADD-2). The page itself is published by legal. */
export const PUBLIC_API_TERMS_URL = "https://www.skoutai.io/legal/api-terms";

/** Why a live key can't be created right now (ADD-3, ADD-4). */
export type LiveKeyBlock = "addon_disabled" | "workspace_suspended" | "live_access_not_enabled" | "user_not_active";

/** GET /api/v1/developer/api-addon (PAPI-020). */
export interface ApiAddonStatus {
  enabled: boolean;
  enabledAt: string | null;
  disabledReason: string | null;
  currentTermsVersion: string;
  acceptedTermsVersion: string | null;
  canCreateTestKeys: boolean;
  canCreateLiveKeys: boolean;
  liveKeyBlock: LiveKeyBlock | null;
  /** The workspace's latest add-on request (open or decided). */
  request: ApiAddonRequest | null;
}

/**
 * Turning the add-on on is a two-step approval: any member asks, a workspace Admin approves (accepting
 * the API terms), then Skout's team gives the final approval. An Admin's own request skips step one.
 */
export type ApiAddonRequestStatus = "pending_workspace_admin" | "pending_ops" | "approved" | "rejected" | "cancelled";

export interface ApiAddonRequest {
  id: string;
  workspace_id: string;
  status: ApiAddonRequestStatus;
  requested_by: string | null;
  requested_by_email: string | null;
  requested_at: string;
  request_note: string | null;
  admin_decided_by: string | null;
  admin_decided_at: string | null;
  terms_version: string | null;
  ops_decided_at: string | null;
  decision_note: string | null;
}

/** Scopes a key can have (KEY-3), with what each one allows. Mirrors PUBLIC_API_SCOPES in the API. */
export const API_KEY_SCOPES = [
  { scope: "search:read", label: "People search" },
  { scope: "people:read", label: "Person lookup and match" },
  { scope: "companies:read", label: "Company lookup, match and jobs" },
  { scope: "contacts:reveal", label: "Email and phone find" },
  { scope: "email:verify", label: "Email verification" },
  { scope: "jobs:read", label: "Async job status" },
  { scope: "scores:write", label: "Lead scoring" },
  { scope: "usage:read", label: "Usage and balance" },
  { scope: "webhooks:manage", label: "Webhooks" },
] as const;
export type ApiKeyScope = (typeof API_KEY_SCOPES)[number]["scope"];

/** KEY-5: no key lives longer than 90 days. */
export const MAX_KEY_LIFETIME_DAYS = 90;
/** UI-2: keys expiring within this many days are highlighted. */
export const KEY_EXPIRY_WARNING_DAYS = 14;
/** KEY-7: grace periods for rotation (the old key keeps working this long). */
export const ROTATION_GRACE_HOURS = [
  { hours: 0, label: "Stop the old key now" },
  { hours: 24, label: "Keep the old key for 24 hours" },
  { hours: 168, label: "Keep the old key for 7 days" },
] as const;
export type RotationGraceHours = (typeof ROTATION_GRACE_HOURS)[number]["hours"];

/** `suspended`: Skout suspended the key (requests get key_suspended); only Skout can lift it. */
export type ApiKeyStatus = "active" | "grace" | "expired" | "revoked" | "suspended";

/** One key as GET /api/v1/developer/keys lists it. Never contains the full key. */
export interface ApiKeyView {
  id: string;
  name: string;
  type: "live" | "test";
  masked_key: string;
  scopes: string[];
  /** Required on new keys (security review F-6); an empty list means the key works from no address. */
  ip_allowlist: string[];
  /** False for keys made before signed requests; a live one must be replaced. */
  can_sign?: boolean;
  daily_credit_cap: number | null;
  monthly_credit_cap: number | null;
  status: ApiKeyStatus;
  created_by: string | null;
  created_at: string;
  expires_at: string;
  grace_until: string | null;
  last_used_at: string | null;
  last_used_ip: string | null;
  revoked_at: string | null;
  revoke_reason: string | null;
  replaced_by: string | null;
  suspended_at?: string | null;
  suspended_reason?: string | null;
}

/** Create and rotate responses carry the full key exactly once. */
export type NewApiKey = ApiKeyView & { key: string };

export interface CreateApiKeyInput {
  name: string;
  type: "live" | "test";
  scopes: ApiKeyScope[];
  ip_allowlist: string[];
  expires_in_days?: number;
  daily_credit_cap?: number | null;
  monthly_credit_cap?: number | null;
}

/** Whole days until `iso` (negative once past). */
export function daysUntil(iso: string, now = new Date()): number {
  return Math.floor((new Date(iso).getTime() - now.getTime()) / 86_400_000);
}

/** What each priced operation is, for the price list (UI-3). Mirrors API_PRICE_OPERATIONS in the API. */
export const API_PRICE_LABELS: Record<string, string> = {
  "search.index_page": "People search (per page)",
  "search.vendor_result": "People search (per extra result)",
  "people.lookup": "Person lookup",
  "companies.lookup": "Company lookup",
  "companies.jobs": "Company jobs",
  "contacts.email_find": "Email find",
  "contacts.phone_find": "Phone find",
  "emails.verify": "Email verification",
  "scores.score": "Lead scoring",
};

export interface UsageRequest {
  created_at: string;
  key: { id: string; name: string; masked_key: string } | null;
  method: string;
  endpoint: string;
  status: number;
  error_code: string | null;
  credits: number;
  request_id: string;
}

/** GET /api/v1/developer/usage (PAPI-083, UI-3). Days are UTC. */
export interface DeveloperUsage {
  credits: { balance: number; held: number; available: number };
  spent: { today: number; this_month: number };
  daily: { date: string; endpoint: string; requests: number; credits: number }[];
  recent: UsageRequest[];
  prices: Record<string, number>;
}

/** Live keys need a fresh step-up token (D7); the API returns 401 step_up_required without one. */
const reauthHeaders = (reauthToken?: string) => (reauthToken ? { "x-reauth-token": reauthToken } : undefined);

export function useDeveloperApi() {
  const fetchApi = useApiFetch();
  const fetchBlob = useApiFetchBlob();
  return {
    getUsage: () => fetchApi<{ data: DeveloperUsage }>("/api/v1/developer/usage"),
    /** The last 30 days of requests as CSV. */
    downloadUsageCsv: () => fetchBlob("/api/v1/developer/usage.csv"),
    /** `your_ip`: the address this browser calls from, to pre-fill a new key's IP allowlist. */
    listKeys: () => fetchApi<{ data: ApiKeyView[]; your_ip?: string }>("/api/v1/developer/keys"),
    createKey: (input: CreateApiKeyInput, reauthToken?: string) =>
      fetchApi<{ data: NewApiKey; notice: string }>("/api/v1/developer/keys", {
        method: "POST",
        body: JSON.stringify(input),
        headers: reauthHeaders(reauthToken),
      }),
    rotateKey: (id: string, graceHours: RotationGraceHours, reauthToken?: string) =>
      fetchApi<{ data: { old: ApiKeyView; replacement: NewApiKey }; notice: string }>(`/api/v1/developer/keys/${id}/rotate`, {
        method: "POST",
        body: JSON.stringify({ grace_hours: graceHours }),
        headers: reauthHeaders(reauthToken),
      }),
    revokeKey: (id: string, reason: string) =>
      fetchApi<{ data: ApiKeyView }>(`/api/v1/developer/keys/${id}/revoke`, {
        method: "POST",
        body: JSON.stringify({ reason }),
      }),
    getAddon: () => fetchApi<ApiAddonStatus>("/api/v1/developer/api-addon"),
    /**
     * Ask for the add-on. A workspace Admin's request also accepts the terms (pass `termsVersion` and a
     * step-up token) and goes straight to Skout's team; anyone else's waits for an Admin.
     */
    requestAddon: (input: { note?: string; termsVersion?: string }, reauthToken?: string) =>
      fetchApi<{ data: ApiAddonRequest }>("/api/v1/developer/api-addon/request", {
        method: "POST",
        body: JSON.stringify({
          ...(input.note ? { note: input.note } : {}),
          ...(input.termsVersion ? { accept_terms: true, terms_version: input.termsVersion } : {}),
        }),
        headers: reauthHeaders(reauthToken),
      }),
    /** Workspace Admin only; accepts the API terms on the workspace's behalf (step-up required). */
    approveAddonRequest: (id: string, termsVersion: string, reauthToken?: string) =>
      fetchApi<{ data: ApiAddonRequest }>(`/api/v1/developer/api-addon/requests/${id}/approve`, {
        method: "POST",
        body: JSON.stringify({ accept_terms: true, terms_version: termsVersion }),
        headers: reauthHeaders(reauthToken),
      }),
    /** Workspace Admin only. */
    rejectAddonRequest: (id: string, reason: string) =>
      fetchApi<{ data: ApiAddonRequest }>(`/api/v1/developer/api-addon/requests/${id}/reject`, {
        method: "POST",
        body: JSON.stringify({ reason }),
      }),
  };
}
