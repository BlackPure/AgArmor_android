# UX-07 — Quick Starter Prompt Chips (`quick_chips.js`)

## Objective
Add collapsible horizontal frosted starter prompt chips (`#aero-quick-chips`) above the composer on empty/home views so Maker can drop common engineering prompts into the input with one thumb tap, without touching `web/main.js` or interfering with Lexical/textarea typing.

## Files to Create / Edit
- **Create** `web/src/patches/quick_chips.js` (pure ES5 IIFE, <=320 lines, trailing LF).
- **Edit** `web/src.manifest`: append `bundle iife patches/quick_chips.js` and `src/patches/quick_chips.js` immediately after `patches/composer_polish.js`.
- **Edit** `web/index.html`: add `<script src="./generated/patches/quick_chips.js"></script>` immediately after `./generated/patches/composer_polish.js` and strictly before `./generated/bridge.core.js`.
- **Generated** (via harness build): `web/generated/patches/quick_chips.js`.
- **Do NOT touch**: `tools/agarmor_harness.py`, `tools/debug.keystore`, `tools/android.jar`, `tools/r8.jar`, `app/src/main/java/com/agy/oauth/**`, `CoreLauncher.java`, `CoreProcessSupervisor.java`, `CoreServerService.java`, `armor/**`, `web/main.js`, `.evoforge/prd.json`. Never run `pm install`.

## Guards & Runtime Contract
- Idempotency guard: `if (window.__AG_QUICK_CHIPS__) return; window.__AG_QUICK_CHIPS__ = true;`.
- Single style guard: `#aero-quick-chips-style`. Single root guard: `#aero-quick-chips` (`role="region"`, `aria-label="Quick starter prompts"`).
- Public API: `window.__agQuickChips = { installed: true, isVisible, isCollapsed, setCollapsed, insertPrompt, refresh }`.
- Pure ES5 only (no `const`/`let`, classes, arrow functions, template literals, `async`/`await`, `for-of`, optional chaining, nullish coalescing). Zero `setInterval`, `fetch` overrides, `innerHTML`, or `preventDefault` on editor keys. Build all DOM via `createElement` + `textContent`.
- Exclude selectors: `#aero-sheet-overlay,#aero-steps-card,[role="dialog"],aside,[data-sidebar]`.

## Empty/Home View Detection & Layout
- Show `#aero-quick-chips` only when ALL hold:
  1. An allowed composer host (`.surface-composer-card` or `.surface-composer`) and editor (`[data-lexical-editor]`, `textarea`, `[contenteditable="true"]`) exist.
  2. Zero conversation message nodes match `.message-row,[data-message-id],[data-testid="message-row"],[data-testid*="chat-message"],[data-role="user"],[data-role="assistant"],[role="article"]`.
  3. `document.documentElement` does not have `aero-composer-kb` (hide when soft keyboard cramps the screen).
  4. Active editor draft is empty (trimmed length === 0).
- Insert `#aero-quick-chips` immediately before `.surface-composer-card` (fallback: before `.surface-composer`), keeping `z-index: 19` (below `#aero-composer-meta` at `20` and `scroll_fab` at `2147482980`) and avoiding any overlap with `#aero-composer-meta`.
- Structure: compact header toggle button (`.aero-qc-toggle`, text `Quick prompts` / `Show prompts`, `aria-expanded`, `aria-controls="aero-quick-chips-rail"`) persisted under `localStorage` key `aero_quick_chips_collapsed` (`'1'`/`'0'`, wrapped in `try/catch`) plus horizontal scrollable rail `#aero-quick-chips-rail` (`overflow-x:auto`, `-webkit-overflow-scrolling:touch`, `overscroll-behavior-x:contain`, hidden scrollbar).
- Provide 6 starter chips (`button.aero-qc-chip`, `type="button"`, `min-height:34px`): `Explain code`, `Debug error`, `Write tests`, `Refactor`, `Summarize diff`, `Security check`, each mapping to a concise, ready-to-edit prompt string.

## Safe Prompt Insertion & Haptics
- `insertPrompt(text)`: locates active editor, calls `focus()`, and:
  - For `TEXTAREA`/`INPUT`: sets value via prototype native setter (`Object.getOwnPropertyDescriptor(proto, 'value').set`) when present, moves caret to end, dispatches bubbling `input` and `change` events.
  - For Lexical/`contenteditable`: collapses selection to end of editor and invokes `document.execCommand('insertText', false, text)` so Lexical internal state updates cleanly; falls back to dispatching `input` if `execCommand` returns false.
- Non-destructive: if editor already has text, prepend a newline or trailing space only when called programmatically; chip taps target empty views.
- Trigger `window.__agHaptics.trigger('light')` inside `try/catch` on chip tap and toggle. Use `stopPropagation()` only on plugin-owned chip/toggle buttons.
- Batch visibility checks via `requestAnimationFrame` from a `MutationObserver` on `document.body` (`childList:true, subtree:true`, ignoring mutations inside `#aero-quick-chips`) plus passive `input`, `focusin`, `popstate`, `resize`, and `{ once:true, passive:true }` `DOMContentLoaded` listeners.

## Dark + Light Styling & Mali GPU Safety
- Font: `'Aero Comfortaa','Comfortaa',system-ui,-apple-system,sans-serif`; chips `font-size:12px`, `font-weight:600`, `border-radius:999px`, `white-space:nowrap`, `touch-action:manipulation`, `-webkit-tap-highlight-color:transparent`.
- Dark (`html:not(.light)`, `html.dark`): chip bg `rgba(15,23,44,0.84)`, border `1px solid rgba(147,183,255,0.22)`, text `#edf3ff`, toggle text `#9db4df`, active/hover bg `rgba(125,166,255,0.18)` with border `rgba(125,166,255,0.52)`, `:focus-visible` ring `0 0 0 2px #7da6ff`.
- Light (`html.light`): chip bg `rgba(255,255,255,0.88)`, border `1px solid rgba(15,23,42,0.12)`, text `#0f172a`, toggle text `#475569`, active/hover bg `rgba(2,132,199,0.12)` with border `rgba(2,132,199,0.44)`, `:focus-visible` ring `0 0 0 2px #0284c7`.
- **Mali GPU safe**: zero `backdrop-filter`, `translateZ`, or `will-change` on individual chips or the scrolling rail; use crisp translucent surfaces and subtle shadows only.
- Transitions: 150ms color/bg/border/opacity under `@media (prefers-reduced-motion:no-preference)`; `transition:none!important` under `@media (prefers-reduced-motion:reduce)`.

## Acceptance Checks
1. `web/src/patches/quick_chips.js` passes static ES5/balance checks (<=320 lines, trailing LF, guarded by `window.__AG_QUICK_CHIPS__`, `#aero-quick-chips`, no `innerHTML`/`setInterval`/`fetch` override/`backdrop-filter`/`translateZ`/`will-change`).
2. Registered in `web/src.manifest` and `web/index.html` immediately after `composer_polish.js` and strictly before `bridge.core.js`; generated bundle matches source.
3. Renders strictly on empty/home view (zero messages, empty draft, no `aero-composer-kb`), collapses cleanly with `localStorage` persistence, and hides immediately once a message exists or draft is typed.
4. One-tap chip populates Lexical (`[data-lexical-editor]`) or `textarea` cleanly without blocking subsequent typing or submission.
5. Full dark + light contrast, `:focus-visible`, `aria-label`/`aria-expanded`/`role="region"`, and `prefers-reduced-motion` rules present.
6. `git status` touches only expected EvoForge/web files (no `do_not_touch` or `prd.json` edits, no `pm install`).
7. `python3 tools/agarmor_harness.py check` exits 0 with valid JS bundles, v2/v3 signed APK, `quick_prompt_chips` matched, and `METRIC` > `88.0`.
