# UX-01: Visual Depth & Chat Polish (`visual_polish.js`)

## Scope & Files
- **Create** `web/src/patches/visual_polish.js` (self-contained ES5-compatible IIFE, 140-240 lines, under 350-line cap).
- **Edit** `web/src.manifest`: append after `patches/swipe_nav.js`:
  ```
  bundle iife patches/visual_polish.js
  src/patches/visual_polish.js
  ```
- **Edit** `web/index.html`: insert `<script src="./generated/patches/visual_polish.js"></script>` immediately after `./generated/patches/swipe_nav.js` and before `./generated/bridge.core.js` (preserve locked core load order).
- **Never touch**: `web/main.js`, `tools/agarmor_harness.py`, `tools/debug.keystore`, `tools/android.jar`, `tools/r8.jar`, `app/src/main/java/com/agy/oauth/**`, `app/src/main/java/com/agy/core/*`, `armor/**`. Do NOT run `pm install`.

## Guards & Lifecycle
- Idempotency guard at top of IIFE:
  ```js
  if (window.__AG_VISUAL_POLISH__) return;
  window.__AG_VISUAL_POLISH__ = true;
  ```
- Single style tag id: `aero-visual-polish-style` (skip injection if already present).
- Inject safely into `document.head || document.documentElement`; if `document.body` is not ready, attach a `{ once: true }` `DOMContentLoaded` listener to apply lightweight runtime class tagging (`aero-glass-depth` on `document.documentElement`).
- Observe message container mutations lightly (throttled via `requestAnimationFrame`, zero layout reads in loop) only if adding `.aero-msg-elevated` to new message bubbles; otherwise keep styling pure CSS selectors to avoid MutationObserver churn.
- Any event listeners must pass `{ passive: true }`. No `setInterval`, no polling, no fetch overrides.

## Visual Craft — Dark Mode (`html:not(.light), html.dark`)
- **Elevated frosted surfaces (`aero-glass-depth`)**: refine `.surface-glass`, `.surface-composer-card`, `[role="dialog"]`, `[role="menu"]`, and sidebar drawers with layered midnight glass (`rgba(15,23,44,0.84)`), hairline borders (`1px solid rgba(147,183,255,0.22)`), and subtle top inner specular highlight (`inset 0 1px 0 rgba(255,255,255,0.12)`).
- **Message rhythm & cards (`aero-msg-elevated`)**: improve vertical breathing room (`gap` / `padding-block` / `line-height: 1.56` on prose paragraphs inside chat/message rows), subtle elevated card tint (`rgba(18,27,52,0.52)`) on user prompt bubbles, delicate left accent border on blockquotes (`#7da6ff` / `rgba(174,154,255,0.55)`), and crisp hairline dividers (`rgba(147,183,255,0.14)`).
- **Typography & hierarchy**: keep `aero_ui.js`'s `Aero Comfortaa` UI/body stack and monospace code stack intact (do NOT override font-family rules); add softer muted text contrast (`#9ab0d9` secondary), refined `::selection` highlight (`rgba(147,183,255,0.32)`), and thin frosted scrollbars (`scrollbar-width: thin`).
- **Tactile micro-interactions**: smooth `transform`/`opacity`/`border-color` transitions (140-180ms `cubic-bezier(0.22,1,0.36,1)`), subtle `:active` press scale (`0.985`) on buttons/chips, gentle focus-visible ring (`0 0 0 2px rgba(125,166,255,0.55)`), and soft fade-rise entrance (`@keyframes aeroMsgIn`) capped at 180ms.
- **Accent palette**: strictly align with `#0b1020`, `#7da6ff`, `#ae9aff`, `#f2a6c8` and `#edf3ff` foreground.

## Light Mode (`html.light`)
- Crisp daylight glass surfaces (`rgba(255,255,255,0.86)` with `rgba(15,23,42,0.10)` hairline borders and soft slate drop shadows `0 6px 20px rgba(15,23,42,0.08)`).
- User message bubbles tinted `rgba(2,132,199,0.07)` with `rgba(2,132,199,0.20)` hairline border; blockquote accent `#0284c7`; `::selection` `rgba(2,132,199,0.20)`; focus-visible ring `0 0 0 2px rgba(2,132,199,0.42)`.
- Ensure readable contrast (>= 4.5:1) for body `#0f172a` and secondary `#475569`.

## Performance, Mobile & A11y Guards
- Respect Mali GPU constraint from `gpu.js`: NEVER add `backdrop-filter`, `transform: translateZ(0)`, or `will-change` to inline `<code>`, `<pre>`, or individual `.message-row` items. Apply blur only to floating/chrome surfaces (dialogs, menus, composer card, sidebar).
- Safe-area awareness on mobile bottom padding (`env(safe-area-inset-bottom)`) and avoid overriding `#aero-pill`, `#aero-steps-card`, `#aero-toast`, or `#aero-swipe-pill` positioning.
- Wrap animations and transitions in `@media (prefers-reduced-motion: no-preference)` (or reset cleanly under `prefers-reduced-motion: reduce`).
- Never suppress `outline` without providing a `:focus-visible` ring.

## Acceptance Checks
1. `web/src/patches/visual_polish.js` exists, is <350 lines, includes `window.__AG_VISUAL_POLISH__`, `#aero-visual-polish-style`, `aero-glass-depth`, `aero-msg-elevated`, and both `html:not(.light)` and `html.light` rules.
2. `web/src.manifest` builds `patches/visual_polish.js` and `web/index.html` loads `./generated/patches/visual_polish.js` before `./generated/bridge.core.js`.
3. `python3 tools/agarmor_harness.py check` exits `0`, prints `[HARNESS] Web bundles verified`, `[HARNESS] APK verified`, and `METRIC=` strictly increased (+4.0 pts for `message_cards_visual`).
4. No `do_not_touch` files modified; `git status` shows only `web/src/patches/visual_polish.js`, `web/src.manifest`, `web/index.html`, and regenerated `web/generated/**` (plus any EvoForge bookkeeping).

