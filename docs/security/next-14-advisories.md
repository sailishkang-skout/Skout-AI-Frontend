# Staying on Next 14: what each high and critical advisory means for us

Written for: the tech lead and the security owner. 7 December 2026.

**Decision so far:** do not upgrade to Next 15 now (frontend #209 not merged). `next` stays at 14.2.35, the newest 14.2 release. **None of these advisories is patched in Next 14**, so `pnpm audit --prod` still reports the `next` ones, and will until we upgrade. What follows is mitigation, based on the advisory texts and our code. No exploit was tried.

## Our setup, which several answers depend on

- Runs on Linux in `node:22-alpine` (musl), as `node server.js` (standalone output), behind Caddy.
- App Router only: no Pages Router, no i18n.
- No `next/image`. `sharp` is not installed.
- Rewrites and redirects have fixed destinations.

## Advisories

| Advisory | What it is | Applies to us? | What was done |
|---|---|---|---|
| GHSA-p293-qw3h-jr36 (critical) | Code execution on servers using a Windows filesystem | No: Linux | Nothing |
| GHSA-2464-fhr4-w9xw (critical) | Code execution through image optimisation of SVG on glibc Linux | No: musl | Image optimiser turned off as well |
| GHSA-2xp9-vwfh-vxw4 (critical) | Code execution through AVIF optimisation, in a library used by `sharp` | Appears not: `sharp` is not installed | Image optimiser turned off |
| GHSA-m99w-x7hq-7vfj, GHSA-p3m5-59mp-jv5r (high) | CPU exhaustion through Server Actions | Did: we had one | Removed it; the advisory says apps without Server Actions are not affected |
| GHSA-h25m-26qc-wcjf, GHSA-q4gf-8mx6-v5v3, GHSA-8h8q-6873-q5fj (high) | Crafted requests to Server Function endpoints exhaust or crash the server | Did | No Server Functions exist now, and the middleware refuses action-shaped requests before their body is read |
| GHSA-89xv-2m56-2m9x (high) | A Server Action can be made to call another host | Did, possibly | The Server Action is gone |
| GHSA-c4j6-fc7j-m34r (high) | A WebSocket upgrade request can make a self-hosted server call other hosts | Possibly | The proxy refuses upgrade requests to the web app (backend repository, `deploy/hetzner/swarm/Caddyfile`). **Not in effect until that is merged and deployed** |
| GHSA-36qx-fr4f-26g5 (high) | Middleware bypass with Pages Router and i18n | No: neither | Nothing |
| GHSA-p9j2-gv94-2wf4 (high) | Server-side request forgery when a rewrite's host name comes from the request | No: destinations are fixed | Nothing |
| GHSA-hrxw-jjj6-2g2j (high, `dompurify` through `posthog-js`) | Sanitiser bypass | Fixed properly | Forced to 3.5.1 |

## Checked on 7 December

Old and new production images built from the project's Dockerfile and run side by side. Not a deployment.

| Request | Before | After |
|---|---|---|
| `/_next/image` | 400 (endpoint answers) | 404 |
| Action-shaped POST to a page, also on an address ending `.png` | 200 or 500, reaching Next's action code | 405 |
| Multipart, form or JSON POST to a page | 200 or 500 | 405 |
| Ordinary pages, gate page, `/app/api/auth/login` | unchanged | unchanged |
| Server actions in the build | 1 | 0 |

The access-code form was also tried in a browser. Both images were Alpine and contained no `sharp`.

`pnpm audit --prod` afterwards: 3 critical and 9 high, **all `next`**; the `dompurify` one is gone.

**Found, not changed:** with the access code switched on, a visitor without it is redirected to `/gate` instead of `/app/gate`, which is a 404. The old code does the same. It does not matter while `GATE_TOKEN` is empty.

## What must stay true

Tests fail if either of the first two stops being true.

- No `"use server"` anywhere in `src`.
- `images.unoptimized: true` in `next.config.mjs`.
- No `sharp` added, no move away from an Alpine image without rereading the table.
- No dynamic host names in rewrites or redirects, no Pages Router with i18n.
- The proxy keeps refusing WebSocket upgrades to the web app, and the web server is not exposed without it.

## What this does not do

- It does not make `pnpm audit` clean. Release gate G4 cannot pass on the audit alone: it needs these accepted as exceptions below, or the upgrade.
- A future Next advisory may have no mitigation and no Next 14 fix.
- Moderate and low advisories were not reviewed.
- The operations portal is a separate app and was not looked at.

## Acceptance

| Question | Decision | Name | Date |
|---|---|---|---|
| Accept the `next` advisories above as mitigated, without patching | | | |
| Review again, or upgrade, by | | | |
