# UX-14 Spec: Message Quick-Action Toolbar (`msg_actions.js`)

## Goal
Add a compact, non-intrusive floating/inline quick-action strip on assistant messages with one-tap **Copy** and **Quote** (insert Markdown `> ` blockquote into composer), haptic confirmation, and toast feedback—pure ES5, zero native button breakage, and Mali GPU safe.

## Files to Create / Edit
1. **Create** `web/src/patches/msg_actions.js` (<= 290 lines, pure ES5 IIFE, trailing LF)
2. **Edit** `web/src.manifest` — append `bundle iife patches/msg_actions.js` + `src/patches/msg_actions.js` right after `patches/reading_bar.js`
3. **Edit** `web/index.html` — insert `<script src="./generated/patches/msg_actions.js"></script>` right after `reading_bar.js` and strictly before `bridge.core.js`
4. **Edit** `web/src/patches/swipe_nav.js` — add `[data-aero-msg-actions]` to `BLOCKED_SEL` so horizontal taps/drags on action pills never trigger edge-swipe nav
5. **Rebuild** via `python3 tools/agarmor_harness.py check` (updates `web/generated/patches/msg_actions.js` and `web/generated/patches/swipe_nav.js`; do NOT touch `web/main.js`, `tools/agarmor_harness.py`, `armor/**`, `oauth/**`, `Core*.java`, or run `pm install`)

## Guards, Contract & Public API
- Idempotency guard: `if (window.__AG_MSG_ACTIONS__) return; window.__AG_MSG_ACTIONS__ = true;`
- Singleton style ID: `#aero-msg-actions-style`
- Public handle: `window.__agMsgActions = { installed: true, refresh, copyFrom, quoteFrom, getCount }`
- Strip attribute: `data-aero-msg-actions="1"` + class `aero-msg-actions` (`role="toolbar"`, `aria-label="Message actions"`)
- Duplicate guard: skip any message node that already owns a `[data-aero-msg-actions]` direct/descendant bar, or is nested inside another matched message node, or sits inside `EXCLUDED_SEL` (`#aero-sheet-overlay,#aero-steps-card,#aero-chat-search,#aero-toast,[role="dialog"],aside,[data-sidebar]`)

## Assistant Detection & Non-Destructive Mounting
- Primary selectors: `[data-role="assistant"],[data-message-author="assistant"],[data-author="assistant"],.assistant-message`
- Fallback selectors (only if not marked user and no descendant matches primary/user): `.message-row,[data-message-id],[data-testid="message-row"],[data-testid*="chat-message"],[role="article"]`
- User exclusion: `[data-role="user"],[data-message-author="user"],[data-author="user"],.user-message`
- Mount as an appended last-child footer strip (`position: relative; z-index: 1`) on the assistant container—never reparent, wrap, or overwrite native action buttons or message content
- Single `MutationObserver` on `document.body` (`childList: true, subtree: true`) ignoring mutations inside `[data-aero-msg-actions]`, `#aero-toast`, and `#aero-steps-card`; rAF-batched scans; pause/skip scans when `document.visibilityState === 'hidden'`; all listeners `{ passive: true }` except button `click` `stopPropagation()`

## Actions: Clean Extraction, Copy, Quote, Haptics & Toast
- **Clean text extractor**: clone message node, remove `[data-aero-msg-actions],.aero-code-bar,.aero-code-expand,button,[role="toolbar"],svg`, then normalize `\r\n?` -> `\n` and collapse 3+ blank lines to 2; skip mounting if trimmed text length < 4
- **Copy**: `navigator.clipboard.writeText(text)` with offscreen `textarea` + `document.execCommand('copy')` fallback; button flips to `Copied` (`data-done="1"`) or `Failed` (`data-err="1"`) for 1500ms; triggers `window.__agHaptics.trigger('success')` / `'error'`
- **Quote**: format trimmed excerpt (capped at 1200 chars with `\u2026`) as `> ` prefixed lines plus trailing `\n\n`; insert into composer via the same safe Lexical/textarea flow as `quick_chips.js` (native value setter + `input`/`change` for `textarea`/`input`; Selection + `execCommand('insertText')` + text-node/`input` fallback for `contenteditable`/`[data-lexical-editor]`); focus composer; trigger `window.__agHaptics.trigger('light')`
- **Toast feedback**: reuse `#aero-toast` via `textContent` only (strip control chars), add `.show`, auto-clear after 1800ms with a single resettable timer (no `innerHTML`, no polling `setInterval`)

## Dark & Light Mode Styling + Accessibility
- No `backdrop-filter`, `translateZ`, or `will-change` on per-message strips (Mali GPU safe)
- Font: `'Aero Comfortaa','Comfortaa',system-ui,-apple-system,sans-serif`; pill buttons `min-height: 30px`, `padding: 0 10px`, `border-radius: 999px`, `font-size: 11px`, `font-weight: 600`, `touch-action: manipulation`, gap `6px`, `margin-top: 6px`
- **Dark** (`html:not(.light)`, `html.dark`): bg `rgba(15,23,44,0.78)`, border `1px solid rgba(147,183,255,0.22)`, text `#dce8ff`, hover/active bg `rgba(125,166,255,0.18)` + border `rgba(125,166,255,0.48)`, `data-done="1"` `#7ee0b8`, `data-err="1"` `#f2a6c8`, `:focus-visible` ring `0 0 0 2px rgba(125,166,255,0.60)`
- **Light** (`html.light`): bg `rgba(255,255,255,0.88)`, border `1px solid rgba(15,23,42,0.12)`, text `#0f172a`, hover/active bg `rgba(2,132,199,0.12)` + border `rgba(2,132,199,0.42)`, `data-done="1"` `#047857`, `data-err="1"` `#be123c`, `:focus-visible` ring `0 0 0 2px rgba(2,132,199,0.55)`
- Motion: `140ms ease` color/bg/border transitions under `@media (prefers-reduced-motion:no-preference)`; `transition: none!important` under `reduce`
- A11y: `type="button"`, descriptive `aria-label` (`"Copy message text"`, `"Quote message to composer"`), high contrast in both themes

## Acceptance Checks
1. `web/src/patches/msg_actions.js` is pure ES5 (zero `const`/`let`/arrow/`class`/template-literal/`async`/`for-of`/optional-chaining), <= 290 lines, zero `innerHTML`/`setInterval`/`fetch` overrides
2. Registered in `web/src.manifest` and `web/index.html` after `reading_bar.js` and before `bridge.core.js`; `[data-aero-msg-actions]` added to `swipe_nav.js` `BLOCKED_SEL`
3. Copy excludes `code_ux.js` toolbar labels and works with clipboard fallback; Quote inserts `> ` blockquote into both `textarea` and `contenteditable` editors without breaking native message buttons
4. Dark & light styles + `prefers-reduced-motion` + `:focus-visible` present; zero `backdrop-filter` / `translateZ` / `will-change` on strips
5. `git status` shows only expected files (zero `do_not_touch`, zero `prd.json` edits, zero `pm install`)
6. `python3 tools/agarmor_harness.py check` exits 0 with all 22 web bundles valid, signed APK verified, and `METRIC=100.0`
