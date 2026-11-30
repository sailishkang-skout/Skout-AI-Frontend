import { useApiFetch } from "./api-client";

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
}

export function useDeveloperApi() {
  const fetchApi = useApiFetch();
  return {
    getAddon: () => fetchApi<ApiAddonStatus>("/api/v1/developer/api-addon"),
    /** Owner only; the server checks the role and the terms version again. */
    enableAddon: (termsVersion: string) =>
      fetchApi<ApiAddonStatus>("/api/v1/developer/api-addon/enable", {
        method: "POST",
        body: JSON.stringify({ accept_terms: true, terms_version: termsVersion }),
      }),
  };
}
