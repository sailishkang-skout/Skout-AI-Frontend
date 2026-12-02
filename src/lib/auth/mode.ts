// Auth mode configuration — Clerk removed (AUTH-FE-18); custom auth is the only live mode
// besides the dev/E2E "stub" bypass.
//
// Imports nothing: the API clients read AUTH_ENABLED while they load, and lib/auth itself leads back to
// them (adapter, account menu, profile). Read from there it could be used before it exists.
export type AuthMode = "custom" | "stub";

const E2E_AUTH_BYPASS = process.env.E2E_AUTH_BYPASS === "true";

// Calculate which adapter to use - preserves existing behavior by default
export function resolveAuthMode(): AuthMode {
  // If we're in a test environment (vitest is running or NODE_ENV=test), always use stub
  const isTestEnvironment = typeof (globalThis as any).vitest !== "undefined" || process.env.NODE_ENV === "test";
  if (isTestEnvironment) {
    return "stub";
  }

  // If E2E auth bypass is enabled, always use stub
  if (E2E_AUTH_BYPASS) {
    return "stub";
  }

  // Fallback to stub for any other case (preserves existing behavior)
  return "custom";
}

export const resolvedAuthMode = resolveAuthMode();
export const AUTH_ENABLED = resolvedAuthMode !== "stub";
