import { NextResponse, type NextRequest } from "next/server";
import { isSameOriginRequest } from "@/lib/auth/bff";
import { APP_BASE_PATH } from "@/lib/auth/routes";
import { GATE_COOKIE_MAX_AGE_SECONDS, GATE_COOKIE_NAME, hashGateToken, safeNextPath } from "@/lib/gate";
import { GATE_TOKEN_VALUE } from "@/lib/gate-token.generated";

export const dynamic = "force-dynamic";

/** An access code and a short path: far more than this is not the gate's form. */
const MAX_BODY_BYTES = 4_096;

/** A path relative to the site, so that a proxy's internal host name never reaches the browser. */
const seeOther = (path: string) => new NextResponse(null, { status: 303, headers: { location: `${APP_BASE_PATH}${path}` } });
const refused = (status: number) => new NextResponse(null, { status });

/**
 * POST /app/gate/unlock: checks the early-access code. A plain endpoint rather than a Server Action, because Next 14 has
 * advisories in how it reads action requests (docs/security/next-14-advisories.md).
 */
export async function POST(request: NextRequest) {
  if (!isSameOriginRequest(request)) return refused(403);
  const length = Number(request.headers.get("content-length"));
  if (!Number.isInteger(length) || length <= 0 || length > MAX_BODY_BYTES) return refused(413);
  if (!request.headers.get("content-type")?.toLowerCase().startsWith("application/x-www-form-urlencoded")) return refused(415);

  const form = new URLSearchParams(await request.text());
  const next = safeNextPath(form.get("next") ?? "/");
  const expected = GATE_TOKEN_VALUE || process.env.GATE_TOKEN;
  if (!expected || form.get("token") !== expected) return seeOther(`/gate?error=1&next=${encodeURIComponent(next)}`);

  const response = seeOther(next);
  response.cookies.set(GATE_COOKIE_NAME, await hashGateToken(expected), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: GATE_COOKIE_MAX_AGE_SECONDS,
  });
  return response;
}
