/**
 * patches/density_a11y.js - UX-10 Density Presets, Font Scale & Full A11y Polish:
 *   - Consumes aero_density (cozy/compact) & aero_font_scale (0.85..1.25) via semantic CSS tokens
 *   - Applies density & typography scale across chat, code, blockquotes, sidebar, composer
 *   - Hydrates ARIA roles/labels on Aero chrome & unlabeled icon controls, dark & light themes
 *   - Pure ES5, zero polling/fetch/innerHTML/layout reads, passive listeners, Mali GPU safe
 */
(function () {
  'use strict';
  if (window.__AG_DENSITY_A11Y__) return;
  window.__AG_DENSITY_A11Y__ = true;

  var STYLE_ID = 'aero-density-a11y-style';
  var DENSITY_KEY = 'aero_density';
  var SCALE_KEY = 'aero_font_scale';
  var CLS_COZY = 'aero-density-cozy';
  var CLS_COMPACT = 'aero-density-compact';
  var MIN_SCALE = 0.85;
  var MAX_SCALE = 1.25;

  var rafId = 0;
  var bodyObserver = null;
  var stepsObserver = null;
  var stepsObservedEl = null;

  function trimStr(s) {
    return typeof s === 'string' ? s.replace(/^\s+|\s+$/g, '') : '';
  }
  function lsGet(k) {
    try { return window.localStorage ? window.localStorage.getItem(k) : null; } catch (_) { return null; }
  }
  function lsSet(k, v) {
    try { if (window.localStorage) window.localStorage.setItem(k, String(v)); } catch (_) {}
  }
  function clampScale(v) {
    var n = parseFloat(v);
    if (!isFinite(n)) return 1;
    if (n < MIN_SCALE) n = MIN_SCALE;
    if (n > MAX_SCALE) n = MAX_SCALE;
    return Math.round(n * 100) / 100;
  }
  function setAttr(el, name, val) {
    if (el && el.getAttribute(name) !== val) el.setAttribute(name, val);
  }

  function getDensity() {
    var root = document.documentElement;
    if (root && root.classList) {
      if (root.classList.contains(CLS_COMPACT)) return 'compact';
      if (root.classList.contains(CLS_COZY)) return 'cozy';
    }
    return lsGet(DENSITY_KEY) === 'compact' ? 'compact' : 'cozy';
  }

  function setDensity(mode, persist) {
    var m = mode === 'compact' ? 'compact' : 'cozy';
    var root = document.documentElement;
    if (root && root.classList) {
      root.classList.toggle(CLS_COMPACT, m === 'compact');
      root.classList.toggle(CLS_COZY, m === 'cozy');
    }
    if (persist !== false) lsSet(DENSITY_KEY, m);
    return m;
  }

  function getFontScale() {
    var root = document.documentElement;
    var inlineVal = (root && root.style) ? trimStr(root.style.getPropertyValue('--aero-font-scale')) : '';
    if (inlineVal) return clampScale(inlineVal);
    var saved = lsGet(SCALE_KEY);
    return saved ? clampScale(saved) : 1;
  }

  function setFontScale(v, persist) {
    var s = clampScale(v);
    var root = document.documentElement;
    if (root && root.style) root.style.setProperty('--aero-font-scale', String(s));
    if (persist !== false) lsSet(SCALE_KEY, s);
    return s;
  }

  function hydrateRootTokens() {
    var root = document.documentElement;
    if (!root) return;
    if (root.classList) {
      var hasCompact = root.classList.contains(CLS_COMPACT);
      var hasCozy = root.classList.contains(CLS_COZY);
      if (hasCompact === hasCozy) {
        setDensity(lsGet(DENSITY_KEY) === 'compact' ? 'compact' : 'cozy', false);
      }
    }
    if (root.style) {
      var raw = trimStr(root.style.getPropertyValue('--aero-font-scale'));
      var val = raw ? clampScale(raw) : clampScale(lsGet(SCALE_KEY));
      if (!raw || String(val) !== raw) root.style.setProperty('--aero-font-scale', String(val));
    }
  }

  function buildStyles() {
    var D = 'html:is(.' + CLS_COZY + ',.' + CLS_COMPACT + ')';
    var ROWS = '.aero-msg-elevated,.message-row,[data-role="user"],[data-role="assistant"],[role="article"]';
    var USER = '.aero-msg-elevated[data-role="user"],[data-message-author="user"],[data-author="user"],.user-message';
    var MONO = "var(--font-mono,'JetBrains Mono','Cascadia Code',ui-monospace,SFMono-Regular,Menlo,monospace)";
    return [
      'html{--aero-font-scale:1;}',
      'html,html.' + CLS_COZY + '{--aero-msg-py:10px;--aero-msg-px:14px;--aero-msg-gap:10px;--aero-msg-lh:1.56;--aero-para-my:0.48em;--aero-fs-body:calc(14.5px * var(--aero-font-scale,1));--aero-fs-code:calc(12.5px * var(--aero-font-scale,1));--aero-code-py:10px;--aero-bq-py:7px;--aero-sidebar-py:8px;--aero-sidebar-gap:6px;--aero-sidebar-fs:calc(13.5px * var(--aero-font-scale,1));--aero-composer-fs:calc(14.5px * var(--aero-font-scale,1));}',
      'html.' + CLS_COMPACT + '{--aero-msg-py:5px;--aero-msg-px:10px;--aero-msg-gap:6px;--aero-msg-lh:1.42;--aero-para-my:0.28em;--aero-fs-body:calc(13.5px * var(--aero-font-scale,1));--aero-fs-code:calc(12px * var(--aero-font-scale,1));--aero-code-py:6px;--aero-bq-py:4px;--aero-sidebar-py:4px;--aero-sidebar-gap:3px;--aero-sidebar-fs:calc(12.5px * var(--aero-font-scale,1));--aero-composer-fs:calc(13.5px * var(--aero-font-scale,1));}',
      'html:not(.light),html.dark{--aero-a11y-focus:#7da6ff;--aero-a11y-ring:rgba(125,166,255,.55);--aero-density-sep:rgba(147,183,255,.12);}',
      'html.light{--aero-a11y-focus:#0284c7;--aero-a11y-ring:rgba(2,132,199,.45);--aero-density-sep:rgba(15,23,42,.10);}',
      D + ' :is(' + ROWS + '){padding-block:var(--aero-msg-py);gap:var(--aero-msg-gap);font-size:var(--aero-fs-body);line-height:var(--aero-msg-lh);}',
      D + ' :is(' + USER + '){padding:var(--aero-msg-py) var(--aero-msg-px);}',
      D + ' :is(' + ROWS + ') :is(p,ul,ol){margin-block:var(--aero-para-my);line-height:var(--aero-msg-lh);}',
      D + ' pre,' + D + ' pre>code{font-size:var(--aero-fs-code);font-family:' + MONO + ';}',
      D + ' pre{padding-block:var(--aero-code-py);}',
      D + ' blockquote{padding-block:var(--aero-bq-py);}',
      D + ' :is(aside,[data-sidebar]) :is(a,button){padding-block:var(--aero-sidebar-py);font-size:var(--aero-sidebar-fs);min-height:36px;}',
      D + ' :is(aside,[data-sidebar]) :is(ul,ol,nav){gap:var(--aero-sidebar-gap);}',
      D + ' :is(aside,[data-sidebar]) hr{border-color:var(--aero-density-sep);}',
      D + ' [data-lexical-editor],' + D + ' .surface-composer textarea{font-size:var(--aero-composer-fs);}',
      'html.' + CLS_COMPACT + ' #aero-quick-chips{padding-block:4px;}',
      'html:not(.light) #aero-pill,html.dark #aero-pill,html:not(.light) #aero-toast,html.dark #aero-toast,html:not(.light) #aero-steps-card,html.dark #aero-steps-card,html:not(.light) #aero-steps-title,html.dark #aero-steps-title{color:#edf3ff;}',
      'html:not(.light) #aero-steps-head .ag-sbtn,html.dark #aero-steps-head .ag-sbtn,html:not(.light) .ag-step-item.st-done .ag-step-txt,html.dark .ag-step-item.st-done .ag-step-txt{color:#9ab0d9;}',
      'html:not(.light) #aero-steps-head,html.dark #aero-steps-head{border-bottom-color:var(--aero-density-sep);}',
      'html.light #aero-pill,html.light #aero-toast,html.light #aero-steps-card{background:rgba(255,255,255,.94);border-color:rgba(15,23,42,.14);color:#0f172a;box-shadow:0 8px 22px rgba(15,23,42,.12);}',
      'html.light #aero-steps-head{background:rgba(15,23,42,.04);border-bottom-color:var(--aero-density-sep);}',
      'html.light #aero-steps-title,html.light .ag-step-txt,html.light .ag-step-item.st-in_progress .ag-step-txt{color:#0f172a;}',
      'html.light #aero-steps-head .ag-sbtn,html.light .ag-step-item.st-done .ag-step-txt{color:#475569;}',
      'html #aero-pill:focus-visible,html #aero-steps-head .ag-sbtn:focus-visible,html:not(.light) :is(aside,[data-sidebar]) :is(a,button):focus-visible,html.dark :is(aside,[data-sidebar]) :is(a,button):focus-visible,html.light :is(aside,[data-sidebar]) :is(a,button):focus-visible{outline:2px solid var(--aero-a11y-focus);outline-offset:2px;box-shadow:0 0 0 3px var(--aero-a11y-ring);}',
      '@media (prefers-reduced-motion:no-preference){' + D + ' :is(' + ROWS + ',blockquote),' + D + ' :is(aside,[data-sidebar]) :is(a,button):not([data-aero-sb-item]):not(.aero-sb-item){transition:padding-block 140ms ease;}}',
      '@media (prefers-reduced-motion:reduce){' + D + ' :is(' + ROWS + ',blockquote),' + D + ' :is(aside,[data-sidebar]) :is(a,button),#aero-pill,#aero-steps-head .ag-sbtn{transition:none!important;}}'
    ].join('\n');
  }

  function injectStyles() {
    if (document.getElementById(STYLE_ID)) return;
    var st = document.createElement('style');
    st.id = STYLE_ID;
    st.textContent = buildStyles();
    (document.head || document.documentElement).appendChild(st);
  }

  function syncStepsButtons(card) {
    if (!card) return;
    var btns = card.querySelectorAll('#aero-steps-head .ag-sbtn');
    if (btns.length > 0) {
      var collapsed = !!(card.classList && card.classList.contains('ag-collapsed'));
      setAttr(btns[0], 'aria-label', collapsed ? 'Expand steps' : 'Collapse steps');
      setAttr(btns[0], 'aria-expanded', collapsed ? 'false' : 'true');
    }
    if (btns.length > 1) {
      setAttr(btns[1], 'aria-label', 'Clear steps');
    }
  }

  function ensureStepsObserver(card) {
    if (!card || typeof window.MutationObserver !== 'function') return;
    if (stepsObservedEl === card && stepsObserver) return;
    if (stepsObserver) {
      try { stepsObserver.disconnect(); } catch (_) {}
    }
    stepsObservedEl = card;
    stepsObserver = new MutationObserver(function () {
      syncStepsButtons(card);
    });
    try {
      stepsObserver.observe(card, { attributes: true, attributeFilter: ['class'] });
    } catch (_) {}
  }

  function refreshA11y() {
    var pill = document.getElementById('aero-pill');
    if (pill) {
      setAttr(pill, 'aria-label', 'Open Aero Control Sheet');
      setAttr(pill, 'aria-haspopup', 'dialog');
      setAttr(pill, 'aria-controls', 'aero-sheet-overlay');
      if (!pill.hasAttribute('aria-expanded')) pill.setAttribute('aria-expanded', 'false');
    }

    var toast = document.getElementById('aero-toast');
    if (toast) {
      setAttr(toast, 'role', 'status');
      setAttr(toast, 'aria-live', 'polite');
      setAttr(toast, 'aria-atomic', 'true');
    }

    var card = document.getElementById('aero-steps-card');
    if (card) {
      setAttr(card, 'role', 'region');
      setAttr(card, 'aria-labelledby', 'aero-steps-title');
      syncStepsButtons(card);
      if (document.visibilityState !== 'hidden') ensureStepsObserver(card);
    }

    var dot = document.getElementById('aero-steps-dot');
    if (dot) setAttr(dot, 'aria-hidden', 'true');

    var list = document.getElementById('aero-steps-list');
    if (list) {
      setAttr(list, 'aria-live', 'polite');
      setAttr(list, 'aria-relevant', 'additions text');
    }

    var sidebars = document.querySelectorAll('aside,[data-sidebar]');
    for (var i = 0; i < sidebars.length; i++) {
      var sb = sidebars[i];
      if (!sb.hasAttribute('aria-label') && !sb.hasAttribute('aria-labelledby')) {
        sb.setAttribute('aria-label', 'Workspace sidebar');
      }
    }

    var titled = document.querySelectorAll('button[title],a[title]');
    for (var j = 0; j < titled.length; j++) {
      var el = titled[j];
      if (el.hasAttribute('aria-label') || el.hasAttribute('aria-labelledby')) continue;
      if (trimStr(el.textContent || '')) continue;
      var t = trimStr(el.getAttribute('title') || '');
      if (t) el.setAttribute('aria-label', t);
    }
  }

  function flushA11y() {
    rafId = 0;
    if (stepsObservedEl && !stepsObservedEl.isConnected) {
      if (stepsObserver) { try { stepsObserver.disconnect(); } catch (_) {} }
      stepsObservedEl = null;
    }
    refreshA11y();
  }

  function scheduleA11y() {
    if (document.visibilityState === 'hidden') return;
    if (!rafId) rafId = window.requestAnimationFrame(flushA11y);
  }

  function onVisibilityChange() {
    if (document.visibilityState === 'hidden') {
      if (rafId) { window.cancelAnimationFrame(rafId); rafId = 0; }
      if (bodyObserver) { try { bodyObserver.disconnect(); } catch (_) {} }
      if (stepsObserver) { try { stepsObserver.disconnect(); } catch (_) {} }
      stepsObservedEl = null;
      return;
    }
    if (bodyObserver && document.body) {
      try { bodyObserver.observe(document.body, { childList: true, subtree: true }); } catch (_) {}
    } else if (document.body) {
      onReady();
      return;
    }
    scheduleA11y();
  }

  function onStorage(ev) {
    var key = ev ? ev.key : null;
    if (key === null || key === DENSITY_KEY) {
      var dVal = (key === DENSITY_KEY) ? ev.newValue : lsGet(DENSITY_KEY);
      setDensity(dVal === 'compact' ? 'compact' : 'cozy', false);
    }
    if (key === null || key === SCALE_KEY) {
      var sVal = (key === SCALE_KEY) ? ev.newValue : lsGet(SCALE_KEY);
      setFontScale(sVal || 1, false);
    }
  }

  function onReady() {
    refreshA11y();
    if (!document.body || typeof window.MutationObserver !== 'function' || bodyObserver) return;
    bodyObserver = new MutationObserver(function (mutations) {
      for (var i = 0; i < mutations.length; i++) {
        if (mutations[i].type === 'childList' && mutations[i].addedNodes && mutations[i].addedNodes.length) {
          scheduleA11y();
          return;
        }
      }
    });
    if (document.visibilityState !== 'hidden') {
      bodyObserver.observe(document.body, { childList: true, subtree: true });
    }
  }

  try {
    hydrateRootTokens();
    injectStyles();
    window.addEventListener('storage', onStorage, { passive: true });
    document.addEventListener('visibilitychange', onVisibilityChange, { passive: true });
    if (document.readyState === 'loading' || !document.body) {
      document.addEventListener('DOMContentLoaded', onReady, { once: true, passive: true });
    } else {
      onReady();
    }
  } catch (_) {}

  window.__agDensityA11y = {
    installed: true,
    getDensity: getDensity,
    setDensity: setDensity,
    getFontScale: getFontScale,
    setFontScale: setFontScale,
    refreshA11y: refreshA11y
  };
})();

