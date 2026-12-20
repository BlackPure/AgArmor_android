# UX-21: One-Tap Export Conversation as Clean Markdown (`export_chat.js`)

## Goal
Add a zero-bloat, pure-ES5 patch that exports the active conversation transcript as clean Markdown (copy to clipboard or save `.md` to Android `Downloads/`) from a frosted action card mounted inside the Aero Control Sheet.

## Files to Create / Edit
- **Create** `web/src/patches/export_chat.js` (<= 330 lines, pure ES5 IIFE, LF with trailing LF).
- **Edit** `web/src.manifest` (preserve CRLF): register `bundle iife patches/export_chat.js` + `src/patches/export_chat.js` right after `patches/markdown_polish.js`.
- **Edit** `web/index.html` (preserve CRLF): load `<script src="./generated/patches/export_chat.js"></script>` right after `markdown_polish.js` and strictly before `./generated/bridge.core.js`.
- **Do NOT touch** `control_sheet.js` (349/350 lines), `AndroidBridge.java`, `FileDownloader.java`, `web/main.js`, or any `do_not_touch` paths. Do NOT run `pm install`.

## Guards, Lifecycle & Public API
- Idempotency guard: `if (window.__AG_EXPORT_CHAT__) return; window.__AG_EXPORT_CHAT__ = true;`
- Singletons: `<style id="aero-export-chat-style">` and sheet card `[data-aero-export-ui="1"]` inside `#aero-sheet .ag-ctrl-list` (placed after `.ag-accent-ui` when present).
- Public handle: `window.__agExportChat = { installed: true, buildMarkdown, getMessageCount, copyMarkdown, downloadMarkdown, refreshUi }`.
- Observer hygiene: mirror `accent_themes.js` — scoped `MutationObserver` on `document.body` (`childList: true` only) to locate `#aero-sheet-overlay`, plus class-attribute observer on the overlay to call `refreshUi()` on `.ag-open`. Disconnect/skip updates when `document.visibilityState === 'hidden'`. Passive listeners only; zero `setInterval`, zero `fetch` overrides, zero `innerHTML`/`outerHTML`, zero React node mutation/reparenting.

## Transcript Extraction & Markdown Serializer
- Select messages matching `msg_actions.js` conventions (`[data-role="user"]`, `[data-message-author="user"]`, `[data-author="user"]`, `.user-message`; assistant equivalents; fallback `.message-row,[data-message-id],[data-testid="message-row"],[data-testid*="chat-message"],[role="article"]`), excluding `#aero-sheet-overlay,#aero-steps-card,#aero-chat-search,#aero-toast,#aero-media-lightbox,[role="dialog"],aside,[data-sidebar]`. Deduplicate nested ancestors so only innermost message nodes are serialized.
- Strip UI noise on cloned/walked nodes: `.aero-code-bar,.aero-code-expand,[data-aero-msg-actions],button,[role="toolbar"],svg,#aero-quick-chips,#aero-composer-meta`.
- Walk DOM nodes safely into clean Markdown:
  - Header: `# <title>` (from `window.__agSwipeNav.getLastTitle()` fallback `document.title` sanitized, default `Conversation`) + `_Exported: <ISO-UTC>_` + `---`.
  - Role headings: `## User`, `## Assistant` (or `## Message N` if unknown).
  - Preserve `h1`-`h6`, fenced `pre > code` (with detected `language-*` / `data-lang` tag and dynamic backtick fence length), inline `code`, `strong`/`b`, `em`/`i`, `blockquote` (preserving `[data-aero-callout]` as `> [!TYPE]`), `ul`/`ol`/`li` (checkboxes `- [x]`/`- [ ]`), GFM `table` (`| col |`), `hr`, `br`, and safe `a[href]` (reject `javascript:` URLs).
  - Normalize line endings to `\n`, collapse 3+ blank lines to 2, trim edges.

## Copy, Native `.md` Save & Feedback
- `copyMarkdown()`: `navigator.clipboard.writeText(md)` with offscreen `<textarea>` + `execCommand('copy')` fallback.
- `downloadMarkdown()`: sanitize title to `[a-z0-9_-]` (<=48 chars) + `-YYYY-MM-DD.md`. Primary path uses existing `window.Android.saveBlob(window.__AG_NATIVE_BRIDGE_TOKEN__, 'data:text/markdown;charset=utf-8;base64,' + utf8ToBase64(md), filename, 'text/markdown')` (handled by `FileDownloader.saveBase64ToDownloads`). Fallback uses `Blob` + temporary `<a download>` + `setTimeout(revokeObjectURL, 2000)`.
- Empty chat (0 messages): disable Copy/Save buttons or return `false`, fire `error` haptic, show `#aero-toast` `"No messages to export"`.
- Feedback: `window.__agHaptics.trigger('success'|'error'|'tick')`, button text reset after `1500ms` (`Copied`/`Saved`/`Failed`), `#aero-toast` via `textContent` (`1800ms` resettable timer).

## Dark + Light Mode Styling & A11y
- Reuse `.ag-ctrl-card`, `.ag-ctrl-col`, `.ag-row-lbl`, `.ag-row-sub` from `control_sheet.js`; add compact `.ag-export-grid` (2-column flex/grid, `gap: 8px`, `min-height: 40px`, `touch-action: manipulation`).
- Dark (`html:not(.light)`, `html.dark`): `background: rgba(15,23,44,0.84)`, `border: 1px solid rgba(147,183,255,0.22)`, `color: #edf3ff`; active/primary `.ag-export-save` uses `var(--aero-accent-soft,#7da6ff33)` + `var(--aero-accent-border,#7da6ff)`; done state `#7ee0b8`, error `#f2a6c8`.
- Light (`html.light`): `background: rgba(255,255,255,0.92)`, `border: 1px solid rgba(15,23,42,0.12)`, `color: #0f172a`; primary accent tint via `var(--aero-accent-soft)` + `var(--aero-accent-ink,var(--aero-accent,#0284c7))`; done `#047857`, error `#be123c`.
- `:focus-visible` uses `outline: 2px solid var(--aero-accent); outline-offset: 2px;`. Wrap transitions in `@media (prefers-reduced-motion:no-preference)` and disable under `reduce`. Zero `backdrop-filter`, `translateZ`, or `will-change`.
- Accessibility: `role="group"`, `aria-label` on buttons and container, `aria-disabled` when empty, live message count subtitle (`e.g. "12 messages · Markdown"`).

## Acceptance Checks
1. `web/src/patches/export_chat.js` is pure ES5 (no `const`/`let`/arrows/`class`/template literals/`async`/`for-of`), <= 330 lines, balanced delimiters, trailing LF.
2. Registered in `web/src.manifest` and `web/index.html` right after `markdown_polish.js` and before `bridge.core.js`; CRLF preserved; generated bundle matches source.
3. No `innerHTML`/`outerHTML`/`setInterval`/`fetch` override/`backdrop-filter`/`translateZ`/`will-change`, zero `do_not_touch` edits, zero `pm install`.
4. Sheet card renders cleanly in dark, light, and all 4 Aero accent presets with 40px+ touch targets and updates count on sheet open.
5. `copyMarkdown()` and `downloadMarkdown()` handle non-empty, empty, UTF-8/emoji, code-fenced, table, and callout content cleanly without console errors.
6. `python3 tools/agarmor_harness.py check` exits `0` (all web bundles valid, APK verified on disk, `METRIC=100.0`).
