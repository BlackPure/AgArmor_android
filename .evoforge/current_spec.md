# UX-12 Spec: In-Chat Search & Message Jump Bar (`chat_search.js`)

## Objective
Add a lightweight, frosted floating in-chat search bar (`#aero-chat-search`) for one-handed mobile message lookup, live match highlighting, prev/next jumping, and clean DOM restoration on close.

## Files to Create / Edit
1. **Create `web/src/patches/chat_search.js`** (pure ES5 IIFE, <=340 lines, trailing LF).
2. **Edit `web/src.manifest`**: append `bundle iife patches/chat_search.js` + `src/patches/chat_search.js` right after `patches/layout_harmony.js`.
3. **Edit `web/index.html`**: load `<script src="./generated/patches/chat_search.js"></script>` right after `layout_harmony.js` and strictly before `bridge.core.js`.
4. **Edit `web/src/patches/control_sheet.js`**: add one compact `Find in Chat` button row (`ag-sh-btn` / `ag-ctrl-card`) that calls `closeSheet()` then `window.__agChatSearch.open()` (guarded with `typeof` check; haptic `'tick'`).
5. **Edit `web/src/patches/swipe_nav.js`**: add `#aero-chat-search` to `BLOCKED_SEL` so edge swipes never hijack search input or button taps.
6. **Edit `web/src/patches/layout_harmony.js`**: add `--aero-z-search: 2147482992` (`Z_SCALE.search`) between `#aero-pill` (`2147482990`) and `#aero-toast` (`2147482995`), and bind `#aero-chat-search{z-index:var(--aero-z-search);}`.

*Do NOT edit `web/main.js`, `tools/agarmor_harness.py`, `armor/**`, `app/src/main/java/com/agy/oauth/**`, or `Core*` files. NEVER run `pm install`.*

## Guards & Runtime Contract
- Idempotency guard: `if (window.__AG_CHAT_SEARCH__) return; window.__AG_CHAT_SEARCH__ = true;`
- Single DOM/style guards: `#aero-chat-search-style` and `#aero-chat-search` (`role="search"`, `aria-label="Search conversation"`, `aria-hidden` synced).
- Public API: `window.__agChatSearch = { installed: true, open, close, toggle, isOpen, find, next, prev, clear, getState }`.
- Triggers: Control Sheet button, `Ctrl+F` / `Cmd+F` (`keydown` handler, skips if inside `.monaco-editor`/`.xterm`, calls `ev.preventDefault()` and opens/focuses input), `Escape` closes bar when open, `Enter` = next match, `Shift+Enter` = prev match.
- Pure ES5 only (no `const`/`let`/arrows/`class`/template literals/`for-of`/`async`/optional chaining). Zero `innerHTML`, `setInterval`, `fetch` overrides, or persistent `MutationObserver`.
- Performance hygiene: 140ms debounce on input; minimum 2 chars before scanning; cap highlights at `MAX_HITS = 250` (display `250+` when capped). Use `TreeWalker(NodeFilter.SHOW_TEXT)` scoped to active chat root (`main`, `[role="main"]`, or `document.body` fallback). Exclude `aside`, `[data-sidebar]`, `script`, `style`, `noscript`, `input`, `textarea`, `select`, `[contenteditable]`, `#aero-*`, `[data-aero-code-bar]`, `[data-aero-code-expand]`, `.monaco-editor`, `.xterm`, `.aero-search-hit`.
- Auto-expand/unhide safety: if a match sits inside a collapsed `code_ux.js` `<pre>`, do not throw; scroll nearest scrollable ancestor cleanly (`scrollIntoView({ block: 'center', behavior: reduced ? 'auto' : 'smooth' })`).
- Clean teardown: `clearHighlights()` unwraps every `<mark class="aero-search-hit">` back to its text node and calls `parent.normalize()` on query clear, input <2 chars, or close. Do not leave stale marks in DOM.
- Accessibility: explicit `type="button"` and `aria-label` on Prev/Next/Clear/Close controls, `min-width: 36px; min-height: 36px` touch targets, `aria-live="polite"` match counter (`0/0`, `2/14`, `1/250+`), restore focus to `lastFocused` on close.
- Haptics: optional `window.__agHaptics.trigger('tick')` on nav/open/close and `'light'` on match wrap-around.

## Layout & Theme Styling
- Position: `position: fixed; top: calc(var(--aero-safe-top, max(10px, env(safe-area-inset-top))) + 4px); left: var(--aero-safe-left, 12px); right: var(--aero-safe-right, 12px); max-width: 440px; margin: 0 auto; z-index: var(--aero-z-search, 2147482992);`
- Responsive 360px-430px: single compact row (`border-radius: 16px`, `padding: 6px 8px`, `gap: 4px`, flex input `min-width: 0; font-size: 14px` to avoid mobile auto-zoom), `touch-action: manipulation`, `backdrop-filter: blur(16px) saturate(145%)` strictly on `#aero-chat-search` only (never on `<mark>`). Zero `translateZ`/`will-change` on marks or rows.
- Dark mode (`html:not(.light)` / `html.dark`): bar `rgba(15,23,44,0.92)`, border `1px solid rgba(147,183,255,0.28)`, text `#edf3ff`, muted `#8fa6cf`, shadow `0 10px 28px rgba(4,8,20,0.52)`; hit mark `background: rgba(125,166,255,0.26); color: inherit; border-radius: 3px;`; active hit `background: rgba(242,166,200,0.52); outline: 1.5px solid #f2a6c8; color: #fff;`; focus-visible `outline: 2px solid #7da6ff; outline-offset: 2px;`.
- Light mode (`html.light`): bar `rgba(255,255,255,0.95)`, border `1px solid rgba(15,23,42,0.14)`, text `#0f172a`, muted `#475569`, shadow `0 8px 24px rgba(15,23,42,0.14)`; hit mark `background: rgba(2,132,199,0.20); color: inherit; border-radius: 3px;`; active hit `background: rgba(2,132,199,0.42); outline: 1.5px solid #0284c7; color: #0f172a;`; focus-visible `outline: 2px solid #0284c7; outline-offset: 2px;`.
- Reduced motion: gate open/close opacity+transform transition to `@media (prefers-reduced-motion: no-preference)`; force `transition: none !important` under `reduce`.

## Acceptance Checks
1. `web/src/patches/chat_search.js` exists (pure ES5 IIFE, <=340 lines, trailing LF) with `__AG_CHAT_SEARCH__`, `#aero-chat-search-style`, `#aero-chat-search`, and full `window.__agChatSearch` API.
2. Registered in `web/src.manifest` and `web/index.html` after `layout_harmony.js` and strictly before `bridge.core.js`; generated bundles match sources (harness trailing-LF convention).
3. `control_sheet.js` exposes a guarded `Find in Chat` action that closes the sheet and opens `#aero-chat-search`; `swipe_nav.js` excludes `#aero-chat-search`; `layout_harmony.js` defines `--aero-z-search: 2147482992`.
4. Live `TreeWalker` highlighting respects exclusions, caps at `250`, supports `Enter`/`Shift+Enter`/`Escape`/`Ctrl+F`, and restores normalized text nodes cleanly with zero leftover `<mark>` tags on close/clear.
5. Both dark and light frosted palettes, 360px-430px single-row mobile fit, ARIA attributes, and `prefers-reduced-motion` rules are present; zero `innerHTML`/`setInterval`/`fetch` overrides or `backdrop-filter` on `<mark>`.
6. `python3 tools/agarmor_harness.py check` exits 0 with all JS bundles valid, APK v2/v3 verified on disk, `METRIC` >= 100.0 (capped at 100.0), zero `do_not_touch` edits, and zero `pm install` calls.
