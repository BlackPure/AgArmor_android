# UX-27: Recent Conversations Quick-Switch Strip (`quick_switch.js`)

## Scope & Files
- **Create:** `web/src/patches/quick_switch.js` (pure ES5 IIFE, LF with trailing LF, `<= 280` lines)
- **Edit:** `web/src.manifest` (preserve CRLF; register `bundle iife patches/quick_switch.js` + `src/patches/quick_switch.js` immediately after `patches/feature_flags.js`)
- **Edit:** `web/index.html` (preserve CRLF; add `<script src="./generated/patches/quick_switch.js"></script>` immediately after `feature_flags.js` and strictly before `./generated/bridge.core.js`)
- **Generated:** Rebuild `web/generated/patches/quick_switch.js` via harness check.
- **Do NOT edit:** `web/src/patches/control_sheet.js` (349L cap), `web/main.js`, `armor/**`, `app/**`, `tools/**`, `.evoforge/prd.json`, or any `do_not_touch` file. Never run `pm install`.

## Guards & Public API
- Idempotency guard: `if (window.__AG_QUICK_SWITCH__) return; window.__AG_QUICK_SWITCH__ = true;`
- Singleton IDs/attributes: `<style id="aero-quick-switch-style">`, sheet section `[data-aero-qs-ui="1"]`.
- Export `window.__agQuickSwitch = { installed: true, getRecent, recordCurrent, clearRecent, switchTo, refreshUi }`.

## Storage, Normalization & Hygiene
- Storage key: `aero_recent_convs` in `localStorage` with `sessionStorage` fallback and in-memory cache (`try/catch` wrapped everywhere).
- Cap at `MAX_RECENT = 5` unique entries `{ path, title, ts }`, newest-first.
- Validate paths strictly against `CONV_RE = /^\/c\/([^/?#]+)/`, normalizing to `/c/<id>` (strip query/hash and reject anything non-matching).
- Sanitize titles (strip control chars `[\x00-\x1f\x7f]+`, collapse whitespace, cap at 36 chars with `\u2026`). Resolve title in order: matching `a[href]` text -> `document.title` stripped of `[-|·–—] (Jetski Web|Antigravity|AgArmor|AGY)` suffix -> `Chat <id8>` fallback; avoid overwriting a good stored title with a generic `Chat <id8>` fallback.
- Track route/title changes with **zero `setInterval`** and **zero `history` monkey-patching**:
  - Passive `popstate`, `hashchange`, `visibilitychange`, `storage` listeners.
  - Passive capture `click` on `a[href^="/c/"]` triggering a deferred `setTimeout(recordCurrent, 250)` + `1200` (cancelled on `hidden`).
  - Optional `<head>`/`<title>` `MutationObserver` (paused/disconnected on `document.visibilityState === 'hidden'`).
  - Record immediately on init and whenever `#aero-sheet-overlay` opens (`ag-open`).

## Control Sheet UI & Navigation
- Mount via scoped body `childList` observer + overlay `class` observer (same pattern as `feature_flags.js`, paused when `hidden`).
- Insert `<section class="ag-sh-sec" data-aero-qs-ui="1" role="region" aria-label="Recent conversations">` inside `#aero-sheet` immediately after the first `.ag-sh-sec` (Live Status) and before Workspace Controls.
- Header row: uppercase `.ag-sh-lbl` (`Recent Chats`) + compact `Clear` button (hidden when list is empty, `min-height: 40px` touch target, `aria-label="Clear recent conversations"`).
- Strip: horizontally scrollable flex row (`overflow-x: auto; scroll-snap-type: x proximity; -webkit-overflow-scrolling: touch; gap: 6px;`) of pill buttons (`min-height: 40px; max-width: 176px;`, `textContent` only, ellipsis overflow). Add `data-no-swipe` on the strip so inner horizontal scrolling never triggers edge swipe.
- Hide the entire section (`hidden` + `display:none`) when `getRecent().length === 0`.
- Mark the active conversation chip with `aria-current="page"` and `.ag-qs-active` styling.
- On tap: haptic `light` (via guarded `window.__agHaptics.trigger`), close sheet (`window.__agControlSheet.close`), then `switchTo(path)` which clicks a matching `a[href]` if in DOM, else `history.pushState(null, '', path)` + safe `PopStateEvent('popstate')` dispatch (fallback `location.assign(path)`).

## Dark + Light Theme & Accessibility
- **Dark (`html:not(.light)`, `html.dark`):** chip bg `rgba(147,183,255,.07)`, border `rgba(147,183,255,.18)`, text `#edf3ff`; active chip bg `var(--aero-accent-soft,rgba(125,166,255,.26))`, border `var(--aero-accent-border,#cfe0ff)`, text `#fff`, subtle `box-shadow: 0 0 10px var(--aero-accent-glow,rgba(125,166,255,.32))`.
- **Light (`html.light`):** chip bg `rgba(15,23,42,.04)`, border `rgba(15,23,42,.12)`, text `#0f172a`; active chip bg `var(--aero-accent-soft,rgba(2,132,199,.14))`, border `var(--aero-accent-border,#0284c7)`, text `var(--aero-accent-ink,#0369a1)`.
- Clear button matches `.ag-sh-btn` dark/light tokens; `:focus-visible` uses `outline: 2px solid var(--aero-accent,#7da6ff); outline-offset: 2px;` (light fallback `#0284c7`).
- Motion: gate `transition` (140ms) inside `@media (prefers-reduced-motion:no-preference)` and disable in `reduce`.
- Performance/safety: **zero** `innerHTML`/`outerHTML`, `setInterval`, `fetch`, `backdrop-filter`, `translateZ`, `will-change`, or layout reads. All DOM text via `textContent`.

## Acceptance Checks
1. `web/src/patches/quick_switch.js` is pure ES5 (zero `const`/`let`/arrow/`class`/template/`async`/`for-of`/`?.`/`??`), LF with trailing LF, `<= 280` lines, balanced JS/CSS delimiters, and guards `__AG_QUICK_SWITCH__`.
2. Registered in `web/src.manifest` and loaded in `web/index.html` right after `feature_flags.js` and strictly before `bridge.core.js`, preserving CRLF on both files.
3. `web/generated/patches/quick_switch.js` matches source (bundler trailing LF convention).
4. Zero edits to `control_sheet.js`, `prd.json`, or any `do_not_touch` file; zero `pm install` calls.
5. Dark + light + all 4 Aero accent presets styled via CSS custom properties with safe fallbacks, `40px` touch targets, `aria-current="page"`, and `prefers-reduced-motion` support.
6. `python3 tools/agarmor_harness.py check` exits `0` with all web bundles valid, signed APK verified on disk, and `METRIC=100.0`.
