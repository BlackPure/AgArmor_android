/**
 * patches/visual_polish.js - UX-01 Visual Depth & Chat Polish for AgArmor-Android:
 *   - Layered frosted midnight glass (dark) & crisp daylight glass (light)
 *   - Elevated message rhythm, user bubble tinting, blockquote & divider craft
 *   - Tactile micro-interactions with prefers-reduced-motion & focus-visible a11y
 *   - Mali GPU safe: blur only on floating/chrome surfaces, never on code/pre/rows
 */
(function () {
  'use strict';
  if (window.__AG_VISUAL_POLISH__) return;
  window.__AG_VISUAL_POLISH__ = true;

  var STYLE_ID = 'aero-visual-polish-style';
  var ROOT_CLASS = 'aero-glass-depth';
  var MSG_CLASS = 'aero-msg-elevated';
  var MSG_SELECTOR = [
    '.message-row',
    '[data-message-id]',
    '[data-testid="message-row"]',
    '[data-testid*="chat-message"]',
    '[data-role="user"]',
    '[data-role="assistant"]',
    '[role="article"]'
  ].join(',');

  var CHROME_DARK = [
    'html.aero-glass-depth:not(.light) .surface-glass,',
    'html.aero-glass-depth.dark .surface-glass,',
    'html.aero-glass-depth:not(.light) .surface-composer-card,',
    'html.aero-glass-depth.dark .surface-composer-card,',
    'html.aero-glass-depth:not(.light) [role="dialog"],',
    'html.aero-glass-depth.dark [role="dialog"],',
    'html.aero-glass-depth:not(.light) [role="menu"],',
    'html.aero-glass-depth.dark [role="menu"],',
    'html.aero-glass-depth:not(.light) [role="listbox"],',
    'html.aero-glass-depth.dark [role="listbox"],',
    'html.aero-glass-depth:not(.light) aside,',
    'html.aero-glass-depth.dark aside,',
    'html.aero-glass-depth:not(.light) [data-sidebar],',
    'html.aero-glass-depth.dark [data-sidebar]'
  ].join('');

  var CHROME_LIGHT = [
    'html.aero-glass-depth.light .surface-glass,',
    'html.aero-glass-depth.light .surface-composer-card,',
    'html.aero-glass-depth.light [role="dialog"],',
    'html.aero-glass-depth.light [role="menu"],',
    'html.aero-glass-depth.light [role="listbox"],',
    'html.aero-glass-depth.light aside,',
    'html.aero-glass-depth.light [data-sidebar]'
  ].join('');

  var USER_BUBBLE_DARK = [
    'html:not(.light) .aero-msg-elevated[data-role="user"],',
    'html.dark .aero-msg-elevated[data-role="user"],',
    'html:not(.light) [data-message-author="user"],',
    'html.dark [data-message-author="user"],',
    'html:not(.light) [data-author="user"],',
    'html.dark [data-author="user"],',
    'html:not(.light) .user-message,',
    'html.dark .user-message'
  ].join('');

  var USER_BUBBLE_LIGHT = [
    'html.light .aero-msg-elevated[data-role="user"],',
    'html.light [data-message-author="user"],',
    'html.light [data-author="user"],',
    'html.light .user-message'
  ].join('');

  function buildStyles() {
    return [
      /* Dark mode palette variables & elevated frosted surfaces */
      'html.aero-glass-depth:not(.light),html.aero-glass-depth.dark{',
      '--aero-bg:#0b1020;--aero-fg:#edf3ff;--aero-muted:#9ab0d9;',
      '--aero-accent:#7da6ff;--aero-lavender:#ae9aff;--aero-rose:#f2a6c8;',
      '--aero-hairline:rgba(147,183,255,.22);--aero-divider:rgba(147,183,255,.14);',
      'scrollbar-color:rgba(147,183,255,.30) transparent;scrollbar-width:thin;}',
      CHROME_DARK + '{',
      'background:rgba(15,23,44,.84)!important;',
      'border:1px solid rgba(147,183,255,.22)!important;',
      'box-shadow:0 10px 30px rgba(4,8,20,.46),inset 0 1px 0 rgba(255,255,255,.12)!important;',
      'backdrop-filter:blur(14px) saturate(142%);-webkit-backdrop-filter:blur(14px) saturate(142%);}',
      /* Message rhythm, cards, blockquotes, dividers (dark) */
      'html:not(.light) .aero-msg-elevated,html.dark .aero-msg-elevated,',
      'html:not(.light) .message-row,html.dark .message-row{',
      'padding-block:8px;gap:10px;border-radius:14px;color:#edf3ff;}',
      'html:not(.light) .aero-msg-elevated p,html.dark .aero-msg-elevated p,',
      'html:not(.light) .message-row p,html.dark .message-row p,',
      'html:not(.light) main p,html.dark main p{line-height:1.56;margin-block:0.42em;}',
      USER_BUBBLE_DARK + '{',
      'background:rgba(18,27,52,.52)!important;',
      'border:1px solid rgba(147,183,255,.18)!important;',
      'box-shadow:inset 0 1px 0 rgba(255,255,255,.08);padding:10px 14px;border-radius:16px;}',
      'html:not(.light) blockquote,html.dark blockquote{',
      'border-left:3px solid #7da6ff;box-shadow:inset 1px 0 0 rgba(174,154,255,.55);',
      'background:rgba(147,183,255,.06);padding:6px 12px;margin:8px 0;color:#c9daf8;border-radius:0 10px 10px 0;}',
      'html:not(.light) hr,html.dark hr{border:0;border-top:1px solid rgba(147,183,255,.14);margin:14px 0;}',
      'html:not(.light) small,html.dark small,html:not(.light) .text-muted,html.dark .text-muted{color:#9ab0d9;}',
      'html:not(.light) ::selection,html.dark ::selection{background:var(--aero-accent-soft,rgba(147,183,255,.32));color:#edf3ff;}',
      /* Thin frosted scrollbars (dark) */
      'html:not(.light) ::-webkit-scrollbar,html.dark ::-webkit-scrollbar{width:5px;height:5px;}',
      'html:not(.light) ::-webkit-scrollbar-track,html.dark ::-webkit-scrollbar-track{background:transparent;}',
      'html:not(.light) ::-webkit-scrollbar-thumb,html.dark ::-webkit-scrollbar-thumb{background:rgba(147,183,255,.28);border-radius:999px;}',
      'html:not(.light) ::-webkit-scrollbar-thumb:hover,html.dark ::-webkit-scrollbar-thumb:hover{background:rgba(174,154,255,.46);}',
      /* Light mode daylight glass, contrast >= 4.5:1 */
      'html.aero-glass-depth.light{',
      '--aero-bg:#ffffff;--aero-fg:#0f172a;--aero-muted:#475569;--aero-accent:#0284c7;',
      '--aero-hairline:rgba(15,23,42,.10);--aero-divider:rgba(15,23,42,.09);',
      'color:#0f172a;scrollbar-color:rgba(15,23,42,.22) transparent;scrollbar-width:thin;}',
      CHROME_LIGHT + '{',
      'background:rgba(255,255,255,.86)!important;',
      'border:1px solid rgba(15,23,42,.10)!important;',
      'box-shadow:0 6px 20px rgba(15,23,42,.08),inset 0 1px 0 rgba(255,255,255,.92)!important;',
      'backdrop-filter:blur(14px) saturate(135%);-webkit-backdrop-filter:blur(14px) saturate(135%);}',
      'html.light .aero-msg-elevated,html.light .message-row{padding-block:8px;gap:10px;border-radius:14px;color:#0f172a;}',
      'html.light .aero-msg-elevated p:not(.text-muted),html.light .message-row p:not(.text-muted),html.light main p:not(.text-muted){line-height:1.56;margin-block:0.42em;color:#0f172a;}',
      USER_BUBBLE_LIGHT + '{',
      'background:rgba(2,132,199,.07)!important;',
      'border:1px solid rgba(2,132,199,.20)!important;',
      'padding:10px 14px;border-radius:16px;color:#0f172a;}',
      'html.light blockquote{border-left:3px solid #0284c7;background:rgba(2,132,199,.05);padding:6px 12px;margin:8px 0;color:#334155;border-radius:0 10px 10px 0;}',
      'html.light hr{border:0;border-top:1px solid rgba(15,23,42,.10);margin:14px 0;}',
      'html.light small,html.light .text-muted{color:#475569;}',
      'html.light ::selection{background:var(--aero-accent-soft,rgba(2,132,199,.20));color:#0f172a;}',
      'html.light ::-webkit-scrollbar{width:5px;height:5px;}',
      'html.light ::-webkit-scrollbar-thumb{background:rgba(15,23,42,.20);border-radius:999px;}',
      /* Mobile safe-area breathing room without touching Aero floating pills/cards */
      '.surface-composer{padding-bottom:max(8px,env(safe-area-inset-bottom));}',
      /* Accessible focus-visible rings (never suppress outline without ring) */
      'html:not(.light) :is(button,a,input,textarea,select,[role="button"],[tabindex]):focus-visible,',
      'html.dark :is(button,a,input,textarea,select,[role="button"],[tabindex]):focus-visible{',
      'outline:none;box-shadow:0 0 0 2px var(--aero-accent-glow,rgba(125,166,255,.55));}',
      'html.light :is(button,a,input,textarea,select,[role="button"],[tabindex]):focus-visible{',
      'outline:none;box-shadow:0 0 0 2px var(--aero-accent-glow,rgba(2,132,199,.42));}',
      /* Motion-safe tactile transitions & message entrance (<= 180ms) */
      '@keyframes aeroMsgIn{from{opacity:0;transform:translateY(5px)}to{opacity:1;transform:translateY(0)}}',
      '@media (prefers-reduced-motion:no-preference){',
      'button:not(#aero-pill):not(.ag-sbtn),[role="button"],[role="menuitem"],[role="option"],a{',
      'transition:transform 150ms cubic-bezier(.22,1,.36,1),opacity 150ms cubic-bezier(.22,1,.36,1),border-color 160ms cubic-bezier(.22,1,.36,1);}',
      'button:not(#aero-pill):not(.ag-sbtn):active,[role="button"]:active{transform:scale(.985);}',
      '.aero-msg-elevated{animation:aeroMsgIn 170ms cubic-bezier(.22,1,.36,1) backwards;}}',
      '@media (prefers-reduced-motion:reduce){',
      '.aero-msg-elevated{animation:none!important;}',
      'button,[role="button"],[role="menuitem"],[role="option"],a{transition:none!important;}}'
    ].join('\n');
  }

  function injectStyles() {
    if (document.getElementById(STYLE_ID)) return;
    var style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = buildStyles();
    (document.head || document.documentElement).appendChild(style);
  }

  var pendingNodes = [];
  var rafId = 0;
  var observer = null;

  function tagNode(node) {
    if (!node || node.nodeType !== 1) return;
    if (node.matches && node.matches(MSG_SELECTOR) && !node.classList.contains(MSG_CLASS)) {
      node.classList.add(MSG_CLASS);
    }
    if (!node.querySelectorAll) return;
    var nested = node.querySelectorAll(MSG_SELECTOR);
    for (var i = 0; i < nested.length; i++) {
      if (!nested[i].classList.contains(MSG_CLASS)) {
        nested[i].classList.add(MSG_CLASS);
      }
    }
  }

  function flushPending() {
    rafId = 0;
    if (document.visibilityState === 'hidden') { pendingNodes = []; return; }
    var batch = pendingNodes;
    pendingNodes = [];
    for (var i = 0; i < batch.length; i++) {
      tagNode(batch[i]);
    }
  }

  function scheduleTag(nodes) {
    if (document.visibilityState === 'hidden') return;
    for (var i = 0; i < nodes.length; i++) {
      if (nodes[i] && nodes[i].nodeType === 1) pendingNodes.push(nodes[i]);
    }
    if (!rafId && pendingNodes.length) {
      rafId = window.requestAnimationFrame(flushPending);
    }
  }

  function activateRuntime() {
    var root = document.documentElement;
    if (root && !root.classList.contains(ROOT_CLASS)) {
      root.classList.add(ROOT_CLASS);
    }
    if (!document.body) return;
    tagNode(document.body);
    if (typeof MutationObserver !== 'function') return;
    if (!observer) {
      observer = new MutationObserver(function (mutations) {
        for (var i = 0; i < mutations.length; i++) {
          var added = mutations[i].addedNodes;
          if (added && added.length) scheduleTag(added);
        }
      });
    }
    if (document.visibilityState !== 'hidden') {
      observer.observe(document.body, { childList: true, subtree: true });
    }
  }

  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'hidden') {
      if (rafId) { window.cancelAnimationFrame(rafId); rafId = 0; }
      pendingNodes = [];
      if (observer) { try { observer.disconnect(); } catch (_) {} }
    } else if (document.body) {
      if (observer) {
        observer.observe(document.body, { childList: true, subtree: true });
        tagNode(document.body);
      } else {
        activateRuntime();
      }
    }
  }, { passive: true });

  try {
    injectStyles();
    if (document.readyState === 'loading' || !document.body) {
      document.addEventListener('DOMContentLoaded', function () { try { activateRuntime(); } catch (_) {} }, { once: true, passive: true });
    } else {
      activateRuntime();
    }
  } catch (_) {}

  window.__agVisualPolish = {
    installed: true,
    styleId: STYLE_ID,
    rootClass: ROOT_CLASS,
    messageClass: MSG_CLASS
  };
})();

