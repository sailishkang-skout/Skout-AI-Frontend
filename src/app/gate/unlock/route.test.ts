// @vitest-environment node
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GATE_COOKIE_NAME, hashGateToken } from "@/lib/gate";
import { POST } from "./route";

vi.mock("@/lib/gate-token.generated", () => ({ GATE_TOKEN_VALUE: "" }));

const ORIGIN = "https://stg.skoutai.io";
function post(form: Record<string, string> | string, headers: Record<string, string> = {}) {
  const body = typeof form === "string" ? form : new URLSearchParams(form).toString();
  return POST(
    new NextRequest(`${ORIGIN}/app/gate/unlock`, {
      method: "POST",
      body,
      headers: { host: "stg.skoutai.io", origin: ORIGIN, "sec-fetch-site": "same-origin", "content-type": "application/x-www-form-urlencoded", "content-length": String(Buffer.byteLength(body)), ...headers },
    })
  );
}

describe("POST /gate/unlock", () => {
  beforeEach(() => vi.stubEnv("GATE_TOKEN", "open-sesame"));
  afterEach(() => vi.unstubAllEnvs());

  it("sets the gate cookie for the right code and goes where the person was going", async () => {
    const res = await post({ token: "open-sesame", next: "/dashboard" });
    expect(res.status).toBe(303);
    expect(res.headers.get("location")).toBe("/app/dashboard");
    const cookie = res.headers.get("set-cookie")!;
    expect(cookie).toContain(`${GATE_COOKIE_NAME}=${await hashGateToken("open-sesame")}`);
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/SameSite=lax/i);
    expect(cookie).not.toContain("open-sesame");
  });

  it("sends a wrong code back to the gate, with no cookie", async () => {
    const res = await post({ token: "guess", next: "/dashboard" });
    expect([res.status, res.headers.get("location"), res.headers.get("set-cookie")]).toEqual([303, "/app/gate?error=1&next=%2Fdashboard", null]);
  });

  it("never redirects off the site", async () => {
    for (const next of ["https://evil.example", "//evil.example", "/\\evil.example"]) {
      expect((await post({ token: "open-sesame", next })).headers.get("location"), next).toBe("/app/sign-in");
    }
  });

  it("accepts no code when none is set", async () => {
    vi.stubEnv("GATE_TOKEN", "");
    const res = await post({ token: "", next: "/dashboard" });
    expect(res.headers.get("set-cookie")).toBeNull();
    expect(res.headers.get("location")).toContain("error=1");
  });

  it("refuses another site's form, an oversized body and other content types", async () => {
    expect((await post({ token: "open-sesame" }, { origin: "https://evil.example", "sec-fetch-site": "cross-site" })).status).toBe(403);
    expect((await post(`token=${"x".repeat(5_000)}`)).status).toBe(413);
    expect((await post({ token: "open-sesame" }, { "content-type": "multipart/form-data; boundary=x" })).status).toBe(415);
  });
});
