/**
 * patches/visual_polish.js - UX-01 Visual Depth & Chat Polish for AgArmor-Android:
 *   - Skin-aware frosted surfaces across all 4 AgArmor skins (Light / Dark / Neon / Mint)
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

  var CHROME_SURFACES = [
    'html.aero-glass-depth .surface-glass,',
    'html.aero-glass-depth .surface-composer-card,',
    'html.aero-glass-depth [role="dialog"],',
    'html.aero-glass-depth [role="menu"],',
    'html.aero-glass-depth [role="listbox"]'
  ].join('');

  var USER_BUBBLE = [
    '.aero-msg-elevated[data-role="user"],',
    '[data-message-author="user"],',
    '[data-author="user"],',
    '.user-message'
  ].join('');

  function buildStyles() {
    return [
      'html.aero-glass-depth{',
      '--aero-bg:var(--background,#121417);--aero-fg:var(--foreground,#f2f4f7);--aero-muted:var(--muted-foreground,#808b98);',
      '--aero-hairline:var(--card-border,rgba(255,255,255,.12));--aero-divider:var(--border,rgba(255,255,255,.08));',
      'scrollbar-color:var(--thumb,#5c6672) transparent;scrollbar-width:thin;}',
      CHROME_SURFACES + '{',
      'background:var(--card,#1b1f24)!important;',
      'border:1px solid var(--card-border,rgba(255,255,255,.12))!important;',
      'box-shadow:0 10px 30px var(--shadow,rgba(0,0,0,.44))!important;}',
      '.aero-msg-elevated,.message-row{',
      'padding-block:8px;gap:10px;border-radius:14px;color:var(--foreground,#f2f4f7);}',
      '.aero-msg-elevated p,.message-row p,main p{line-height:1.56;margin-block:0.42em;}',
      USER_BUBBLE + '{',
      'background:var(--user-bubble-bg,#1b1f24)!important;',
      'border:1px solid var(--user-bubble-border,#e8e6df)!important;',
      'color:var(--user-bubble-fg,#f2f4f7)!important;padding:10px 14px;border-radius:16px;}',
      'blockquote{',
      'border-left:3px solid var(--active-border,#dce4ec);',
      'background:var(--muted,rgba(255,255,255,.04));padding:6px 12px;margin:8px 0;color:var(--text-2,#b3bcc7);border-radius:0 10px 10px 0;}',
      'hr{border:0;border-top:1px solid var(--border,rgba(255,255,255,.08));margin:14px 0;}',
      'small,.text-muted{color:var(--muted-foreground,#808b98);}',
      '::selection{background:var(--editor-selection-background,rgba(220,228,236,.24));color:var(--selection-fg,var(--foreground,#f2f4f7));}',
      '::-webkit-scrollbar{width:5px;height:5px;}',
      '::-webkit-scrollbar-track{background:transparent;}',
      '::-webkit-scrollbar-thumb{background:var(--thumb,#5c6672);border-radius:999px;}',
      '.surface-composer{padding-bottom:max(8px,env(safe-area-inset-bottom));}',
      ':is(button,a,select,[role="button"]):focus-visible{',
      'outline:none;box-shadow:0 0 0 2px var(--focus-ring,rgba(203,213,225,.45));}',
      '@keyframes aeroMsgIn{from{opacity:0;transform:translateY(5px)}to{opacity:1;transform:translateY(0)}}',
      '@media (prefers-reduced-motion:no-preference){',
      'button:not(#aero-pill),[role="button"],[role="menuitem"],[role="option"],a{',
      'transition:transform 150ms cubic-bezier(.22,1,.36,1),opacity 150ms cubic-bezier(.22,1,.36,1),border-color 160ms cubic-bezier(.22,1,.36,1);}',
      'button:not(#aero-pill):active,[role="button"]:active{transform:scale(.985);}',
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

