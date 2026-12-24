# ADR-012: Drop the "AI product" look; allow 3D on the landing page only

- **Status:** Accepted (maintainer decision D1, 2026-12-11). Partly superseded by [ADR-016](016-campus-redesign.md): no translucent surfaces and no study-line accents, both themes are equal, and the compass replaces the grade terrain on the landing page. The anti-slop list and the 3D guardrails stand.
- **Date:** 2026-12-11
- **Related Issue / Requirement:** `UX-01`, `UX-05`, `UX-06`, `PERF-03`, `CAT-11`, ADR-002, ADR-011;
  feedback round 2026-12-11, I-2 and I-7

## Context

ADR-011 (still Proposed, never formally accepted) made [`DESIGN.md`](../../DESIGN.md) the design authority and, through it, mandated a
"frontier AI product" look (Linear, Vercel, Perplexity): an aurora canvas, glass on every card,
glow shadows, gradient text, sparkle icons on assistant entry points, glowing planner nodes and a
"Compass AI warming up" orb. The 2026-12-11 feedback round (I-2) found that this decoration carries
no information, gives every page the same stock structure and makes nothing stand out. ADR-011
also forbade WebGL and any 3D dependency, while the landing page (I-7) is asked to "feel more
3D", which CSS alone does poorly.

## Decision

This ADR supersedes the parts of ADR-011 listed here. The rest of ADR-011 stands: `DESIGN.md` is
the design authority, dark is the reference theme, light stays and passes the same WCAG checks,
motion is opacity and transform, no invented data, the search "AI overview" stays an entry point.

**1. The "frontier AI product" look is dropped.** `DESIGN.md` no longer asks for:
- the aurora and dot-grid canvas (the canvas is flat `background`);
- glass on every card (cards are solid; translucency is kept only for chrome that floats over
  scrolling content: header, command palette, assistant dock);
- glow shadows, glowing dots, nodes or gauges;
- gradient text, and gradients used as decoration;
- sparkle icons or any icon that stands for "AI"; assistant entry points use a plain, specific
  label ("Ask about this course");
- the "Compass AI warming up" orb and other pulsing placeholders.

The I-2 anti-slop checklist is now part of `DESIGN.md` ("Do's and Don'ts") and every UI PR is
reviewed against it.

**2. 3D is allowed on the landing page (`/`) only**, with WebGL or a 3D library. No library is
named here; the PR that adds one says why (AGENTS.md). Every other page keeps CSS-only depth.
Guardrails, all required:
- **Not in first-load JS.** The 3D code and its assets load after first paint (dynamic import on
  idle or viewport entry). The route's first-load JS stays within the existing web bundle budget
  (`PERF-03`); the PR records the numbers.
- **Static fallback.** A static image, SVG or CSS rendering of the same visual is server-rendered
  and shown first. It stays (the 3D never loads) under `prefers-reduced-motion: reduce`,
  `navigator.connection.saveData`, on low-power devices (a cheap check, for example few CPU cores
  or little device memory, or the browser refusing a WebGL context) and when WebGL fails.
- **Phones get a real visual**, at least the fallback.
- **LCP.** Home LCP ≤ 2.5 s on a throttled mid-range phone profile. The LCP element must not be
  the canvas or wait for it.
- **Cost while running.** Rendering pauses when the canvas is off-screen or the tab is hidden.
- **Accessibility and honesty.** The canvas is decorative (`aria-hidden`) or has a text
  equivalent next to it. Text over it meets 4.5:1. Any course code, number or statistic shown in
  3D is real data from the API (`CAT-11`, `UX-05`), never a placeholder.

**3. CSP facts a 3D page must respect** (ADR-002, `web/proxy.ts`). `/` is an uncached page, so it
gets `script-src 'self' 'nonce-…' 'strict-dynamic'`. Today's policy means:
- **No `'unsafe-eval'`** in production: code that uses `eval` or `new Function` (some shader or
  code-generation helpers do) fails.
- **No `'wasm-unsafe-eval'`**: WebAssembly cannot compile, so WASM decoders (compressed meshes or
  textures, physics engines) fail. Use uncompressed assets or plain-JS decoders.
- **No `worker-src` or `child-src`**: workers fall back to `script-src`, which has no `blob:` or
  `data:`, so inline workers built from a Blob URL are blocked. A same-origin worker file is
  likely blocked too: `'strict-dynamic'` makes the browser ignore `'self'`, and a worker script
  cannot carry a nonce. Plan for no workers unless the CSP changes (with an e2e CSP test).
- **`img-src 'self' data:`**: no `blob:` images (loaders that unpack embedded textures to Blob
  URLs fail) and no remote textures.
- **`connect-src 'self'`**: no `fetch` to another origin, so no models, HDR or environment maps,
  decoders or fonts from a CDN; `fetch` of `data:` URIs is blocked too. Serve every asset from
  our own origin (`web/public/`).
- **`style-src 'self' 'unsafe-inline'`**: inline styles work.

Loosening any of these changes ADR-002 and `web/proxy.ts` **in the same PR**, with the e2e CSP
check updated and the reason stated.

## Alternatives Considered

- **Keep the ADR-011 look:** no work, but the maintainer rejected it in the I-2 review.
- **Strip all decoration, including on the landing page:** consistent, but the maintainer asked
  for an expressive, more 3D landing page (I-7).
- **Allow 3D everywhere:** more freedom, but adds GPU and bundle cost to the pages students use
  for work (course, search, plan), where it carries no information.
- **CSS-only 3D on the landing page:** no CSP or bundle risk, but limited; the designer can still
  choose it, as nothing forces WebGL.

## Consequences

- `DESIGN.md` is rewritten (same PR). The shell, shared components and pages are restyled in
  later PRs (WP-F, WP-G2, WP-H); until then the code still shows parts of the old look.
- `docs/design/README.md` "calm and dense" (`UX-06`) is the tone again.
- A 3D landing page needs a fallback path and a device check, and its PR must report bundle,
  LCP and CSP results.

## Revisit Trigger

The landing page misses the LCP or bundle budget, a 3D need appears on another page, or the CSP
changes (ADR-002 revisited).
