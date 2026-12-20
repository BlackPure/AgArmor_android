# UX-20 Spec: Markdown Tables, Callouts & Blockquotes Mobile Polish

## Goal
Elevate readability and touch ergonomics of rendered Markdown inside chat messages with responsive horizontally scrollable wide tables and edge-fade cues, frosted blockquotes and semantic GitHub-style callouts, and refined inline code and list rhythm — pure ES5, React/streaming safe, zero bloat.

## Files to Create / Edit
- **Create** `web/src/patches/markdown_polish.js` (pure ES5 IIFE, <=320 lines, LF endings + trailing LF).
- **Edit** `web/src.manifest` (preserve CRLF): register `bundle iife patches/markdown_polish.js` / `src/patches/markdown_polish.js` immediately after `patches/sidebar_polish.js`.
- **Edit** `web/index.html` (preserve CRLF): add `<script src="./generated/patches/markdown_polish.js"></script>` immediately after `sidebar_polish.js` and strictly before `./generated/bridge.core.js`.
- **Edit** `web/src/patches/swipe_nav.js`: append `.aero-md-table-wrap` to `BLOCKED_SEL` (no extra lines; keep <=350) so horizontal panning inside wide tables never triggers edge swipe-back.
- **Rebuild via harness**: `web/generated/patches/markdown_polish.js` and `web/generated/patches/swipe_nav.js`.
- **Do NOT touch**: `tools/**`, `app/src/main/java/com/agy/oauth/**`, `Core*.java`, `armor/**`, `web/main.js`, `.evoforge/prd.json`, and NEVER run `pm install`.

## Guards, Scope & Public API
- Idempotency guard: `if (window.__AG_MARKDOWN_POLISH__) return; window.__AG_MARKDOWN_POLISH__ = true;`
- Singleton style tag: `<style id="aero-markdown-polish-style">`.
- Data attributes: `data-aero-md-table="1"` (class `.aero-md-table-wrap`), `data-aero-callout="note|tip|important|warning|caution"`, `data-aero-md-list="1"`.
- Public handle: `window.__agMarkdownPolish = { installed: true, refresh: refresh, getCounts: getCounts }` (`{ tables, callouts }`).
- Scope root: `:is(.aero-msg-elevated,.message-row,[data-role="assistant"],[data-role="user"],[role="article"],.prose,.markdown-body,main)`.
- Strict exclusions: `.monaco-editor,.xterm,.cm-editor,[contenteditable="true"],[data-lexical-editor],pre,#aero-sheet-overlay,#aero-steps-card,#aero-toast,#aero-chat-search,#aero-media-lightbox,aside,[data-sidebar],[data-aero-msg-actions],.aero-code-bar,.aero-code-expand`.

## Architecture & Mobile Behavior
1. **Non-Reparenting Wide Tables (React-Safe)**:
   - NEVER reparent React-owned `<table>` nodes (avoids streaming/unmount `NotFoundError: removeChild`).
   - If a table's direct parent is a dedicated single-child scroll container (`overflow-x: auto|scroll` or only child is `table`), tag that parent `.aero-md-table-wrap` + `data-aero-md-table="1"`; otherwise apply `.aero-md-table-wrap` + `data-aero-md-table="1"` directly on `<table>` with `display:block;width:max-content;max-width:100%;overflow-x:auto;-webkit-overflow-scrolling:touch;touch-action:pan-x pan-y;border-radius:12px;`.
   - Use CSS `background-attachment:local,local,scroll,scroll` dual-edge fade gradients so left/right scroll hints work with zero scroll listeners and zero layout thrash.
   - Style `thead th` (semi-bold, subtle header tint, `white-space:nowrap`), `td` (`font-variant-numeric:tabular-nums`, comfortable mobile padding scaling with `aero-density-compact`/`cozy`), hairline row dividers, and subtle zebra striping.
2. **Frosted Blockquotes & Callouts**:
   - Preserve `border-left-color: var(--aero-accent)` on plain `blockquote` (compatibility with `visual_polish.js` and `accent_themes.js`).
   - Refine blockquote padding, inner margin, rounded right corners (`0 12px 12px 0`), and nested blockquote indentation.
   - Detect leading alert tags (`[!NOTE]`, `[!TIP]`, `[!IMPORTANT]`, `[!WARNING]`, `[!CAUTION]`) via `textContent` prefix match (no `innerHTML`) and set `data-aero-callout` on the `blockquote` for distinct left-rail accent, soft tinted fill, and subtle border.
3. **Inline Code & List Rhythm**:
   - Style inline `:not(pre) > code` with `var(--font-mono,'JetBrains Mono',ui-monospace,monospace)`, `font-size:0.9em`, compact padding (`1px 5px`), `border-radius:6px`, and `overflow-wrap:break-word` (never touch `pre code`).
   - Refine `ul`/`ol` vertical spacing (`0.45em`), nested list margin, `li` line-height (`1.54`), and marker tint using `var(--aero-accent)` / theme-safe contrast; align `li > input[type="checkbox"]` cleanly with `vertical-align:middle`.
4. **Performance & Frame-Budget Hygiene**:
   - Single rAF-batched `MutationObserver` (`childList:true,subtree:true`, ignoring self-attribute churn) scoped to `main` or `#root` fallback, paused cleanly on `document.visibilityState === 'hidden'` and resumed + refreshed on `'visible'`.
   - Passive `{ passive: true }` listeners (`visibilitychange`, `popstate`, `{ once: true, passive: true }` `DOMContentLoaded`).
   - Zero `setInterval`, `innerHTML`/`outerHTML`, `fetch` overrides, `preventDefault`, `backdrop-filter`, `translateZ`, or `will-change` (Mali GPU safe).

## Dark + Light Mode Styling
- **Dark (`html:not(.light)`, `html.dark`)**:
  - Table container: `background:rgba(15,23,44,0.72)`, `border:1px solid rgba(147,183,255,0.20)`, header `rgba(147,183,255,0.10)`, row hairline `rgba(147,183,255,0.12)`, zebra `rgba(147,183,255,0.04)`, edge fade `rgba(11,16,32,0.88) -> transparent`, text `#edf3ff`.
  - Inline code: `background:rgba(147,183,255,0.12)`, `border:1px solid rgba(147,183,255,0.18)`, color `#dbeafe`.
  - Callout accents (left-rail / soft tint): note `#7da6ff`, tip `#34d399`, important `#ae9aff`, warning `#fbbf24`, caution `#f2a6c8` (all low-alpha fills `0.09-0.11`, crisp `#edf3ff` body contrast).
- **Light (`html.light`)**:
  - Table container: `background:rgba(255,255,255,0.92)`, `border:1px solid rgba(15,23,42,0.12)`, header `rgba(15,23,42,0.05)`, row hairline `rgba(15,23,42,0.09)`, zebra `rgba(15,23,42,0.025)`, edge fade `rgba(241,245,249,0.92) -> transparent`, text `#0f172a`.
  - Inline code: `background:rgba(15,23,42,0.06)`, `border:1px solid rgba(15,23,42,0.11)`, color `#0f172a`.
  - Callout accents: note `#0284c7`, tip `#059669`, important `#6366f1`, warning `#d97706`, caution `#be123c` (soft `0.06-0.08` fills, `#1e293b` body text >=4.5:1 contrast).
- **Motion & A11y**: `prefers-reduced-motion:reduce` disables transitions; `prefers-reduced-motion:no-preference` uses `<=140ms` color/border transitions; `:focus-visible` ring on scrollable table containers (`outline:2px solid var(--aero-accent)`).

## Acceptance Checks
1. `web/src/patches/markdown_polish.js` exists, is pure ES5 (zero `const`/`let`/arrow/`class`/template/`async`/`for-of`/`?.`/`??`), <=320 lines, balanced delimiters, trailing LF, guarded by `window.__AG_MARKDOWN_POLISH__`, exposes `window.__agMarkdownPolish`.
2. Registered in `web/src.manifest` and `web/index.html` immediately after `sidebar_polish.js` and strictly before `bridge.core.js`; CRLF preserved; generated bundle matches source.
3. Zero React-node reparenting; zero banned APIs (`setInterval`, `innerHTML`, `fetch`, `backdrop-filter`, `translateZ`, `will-change`); `visibilitychange` pauses/resumes observer cleanly.
4. `swipe_nav.js` `BLOCKED_SEL` contains `.aero-md-table-wrap` and file stays <=350 lines.
5. Both dark (`html:not(.light)` / `html.dark`) and light (`html.light`) palettes, all 5 callout types, plain blockquote `--aero-accent` compatibility, inline code exclusions (`:not(pre) > code`), and `prefers-reduced-motion` rules are verified present.
6. Zero `do_not_touch` edits, zero `pm install` calls, and `python3 tools/agarmor_harness.py check` exits `0` with all web bundles and signed APK verified.
