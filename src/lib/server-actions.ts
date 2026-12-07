/**
 * This app has no Server Actions, and Next 14 has advisories in how it reads requests to them
 * (docs/security/next-14-advisories.md). So a page takes only reads: anything Next could read as an action is refused
 * in middleware, before its body is read. Only the app's own endpoints take writes.
 */
const READS = new Set(["GET", "HEAD", "OPTIONS"]);

export function couldBeServerAction(method: string, pathname: string, headers: Headers): boolean {
  if (headers.has("next-action")) return true;
  if (READS.has(method.toUpperCase())) return false;
  // The path may or may not still carry the base path.
  const path = pathname.replace(/^\/app(?=\/|$)/, "").replace(/\/+$/, "");
  return !(path.startsWith("/api/") || path === "/gate/unlock");
}
