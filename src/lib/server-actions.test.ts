// @vitest-environment node
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { NextRequest, type NextFetchEvent } from "next/server";
import { describe, expect, it } from "vitest";
import nextConfig from "../../next.config.mjs";
import middleware, { config } from "../middleware";
import { couldBeServerAction } from "./server-actions";

const action = (headers: Record<string, string> = {}) => new Headers(headers);

describe("Server Actions are neither used nor served (Next 14 advisories)", () => {
  it("has none: adding one would bring the advisories back", () => {
    const walk = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]));
    const using = walk(path.resolve(__dirname, ".."))
      .filter((f) => /\.(ts|tsx|js|jsx)$/.test(f) && !/\.test\./.test(f))
      .filter((f) => /^\s*["']use server["'];?\s*$/m.test(readFileSync(f, "utf8")));
    expect(using).toEqual([]);
  });

  it("refuses anything Next could read as an action, and nothing else", () => {
    expect(couldBeServerAction("POST", "/app/sign-in", action({ "next-action": "abc" }))).toBe(true);
    expect(couldBeServerAction("GET", "/app/sign-in", action({ "next-action": "abc" }))).toBe(true);
    expect(couldBeServerAction("POST", "/app/dashboard", action())).toBe(true);
    expect(couldBeServerAction("POST", "/app/enrichment/people/x.png", action())).toBe(true);
    expect(couldBeServerAction("PUT", "/", action())).toBe(true);
    expect(couldBeServerAction("GET", "/app/dashboard", action())).toBe(false);
    expect(couldBeServerAction("HEAD", "/app", action())).toBe(false);
    for (const own of ["/app/api/auth/login", "/api/auth/refresh", "/app/gate/unlock", "/gate/unlock/"]) {
      expect(couldBeServerAction("POST", own, action()), own).toBe(false);
    }
  });

  it("is applied by the middleware before anything else, health checks included", async () => {
    const res = await middleware(new NextRequest("https://stg.skoutai.io/app/sign-in", { method: "POST", headers: { "next-action": "abc", "user-agent": "ELB-HealthChecker/2.0" } }), {} as NextFetchEvent);
    expect(res.status).toBe(405);
  });

  it("runs the middleware for action-shaped requests whatever the path looks like", () => {
    const byHeader = config.matcher.filter((m): m is Exclude<(typeof config.matcher)[number], string> => typeof m !== "string");
    expect(byHeader.map((m) => [m.source, m.has[0]!.key])).toEqual([["/:path*", "next-action"], ["/:path*", "content-type"]]);
  });

  it("keeps the image optimiser off", () => {
    expect((nextConfig as { images?: { unoptimized?: boolean } }).images?.unoptimized).toBe(true);
  });
});
