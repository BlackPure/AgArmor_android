/**
 * patches/sidebar_polish.js - UX-19 Sidebar Conversation List Visual Polish:
 *   - Frosted item hover/active elevation & accent left-rail indicator on active conversations
 *   - Tactile mobile press feedback & optional passive haptic tap on conversation rows
 *   - Full parity across all 4 Aero accent presets, dark/light modes, and density_a11y tokens
 *   - Pure ES5 IIFE, single rAF-batched MutationObserver, passive listeners, Mali-GPU safe
 */
(function () {
  'use strict';
  if (window.__AG_SIDEBAR_POLISH__) return;
  window.__AG_SIDEBAR_POLISH__ = true;

  var STYLE_ID = 'aero-sidebar-polish-style';
  var SIDEBAR_SEL = 'aside, [data-sidebar]';
  var ITEM_SEL = 'a[href^="/c/"], button[data-conversation-id], [data-testid*="conversation"], .sidebar-row, [class*="sidebar-button"]';
  var EXCLUDE_SEL = '.sidebar-product-name-button, hr, [data-sidebar-toggle], [data-testid*="collapse"], [data-testid*="sidebar-toggle"]';
  var ITEM_ATTR = 'data-aero-sb-item';
  var ACTIVE_ATTR = 'data-aero-sb-active';
  var CONV_RE = /^\/c\/([^/?#]+)/;
  var SIDEBAR_OBS_OPTS = {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ['aria-current', 'aria-selected', 'data-active', 'data-selected', 'href']
  };

  var rafId = 0, observer = null, observedRoots = [], watchingFallback = false, taggedCount = 0;

  function buildStyles() {
    var SB = ':is(aside,[data-sidebar])';
    var IT = SB + ' [' + ITEM_ATTR + '="1"]';
    var ACT = IT + '[' + ACTIVE_ATTR + '="1"]';
    var HEAD = SB + ' :is(h1,h2,h3,h4,h5,h6,[role="heading"],[data-sidebar-section-label],.sidebar-section-title)';
    var SEP = SB + ' :is(hr,[role="separator"])';
    return [
      IT + '{position:relative;border-radius:10px;border:1px solid transparent;padding-inline:10px;min-height:36px;touch-action:manipulation;}',
      IT + '::before{content:"";position:absolute;left:2px;top:7px;bottom:7px;width:3px;border-radius:999px;opacity:0;transform:scaleY(0.45);pointer-events:none;}',
      '@media (hover:hover){',
      'html:not(.light) ' + IT + ':hover,html.dark ' + IT + ':hover{background:rgba(147,183,255,0.09);border-color:rgba(147,183,255,0.16);}',
      'html.light ' + IT + ':hover{background:rgba(15,23,42,0.05);border-color:rgba(15,23,42,0.09);}',
      '}',
      'html:not(.light) ' + ACT + ',html.dark ' + ACT + '{background:var(--aero-accent-soft,rgba(125,166,255,0.15));border-color:var(--aero-accent-border,rgba(125,166,255,0.34));color:#edf3ff;box-shadow:inset 0 1px 0 rgba(255,255,255,0.10),0 4px 12px rgba(4,8,20,0.28);}',
      'html:not(.light) ' + ACT + '::before,html.dark ' + ACT + '::before{opacity:1;transform:scaleY(1);background:linear-gradient(180deg,var(--aero-accent,#7da6ff),var(--aero-accent-2,#ae9aff),var(--aero-accent-3,#f2a6c8));box-shadow:0 0 8px var(--aero-accent-glow,rgba(125,166,255,0.45));}',
      'html:not(.light) ' + IT + ':active,html.dark ' + IT + ':active{background:rgba(147,183,255,0.14);transform:scale(0.985);}',
      'html.light ' + ACT + '{background:var(--aero-accent-soft,rgba(2,132,199,0.10));border-color:var(--aero-accent-border,rgba(2,132,199,0.28));color:var(--aero-accent-ink,#0c4a6e);box-shadow:inset 0 1px 0 rgba(255,255,255,0.85),0 2px 8px rgba(15,23,42,0.06);}',
      'html.light ' + ACT + '::before{opacity:1;transform:scaleY(1);background:linear-gradient(180deg,var(--aero-accent,#0284c7),var(--aero-accent-2,#6366f1));}',
      'html.light ' + IT + ':active{background:rgba(15,23,42,0.08);transform:scale(0.985);}',
      HEAD + '{letter-spacing:0.04em;}',
      'html:not(.light) ' + HEAD + ',html.dark ' + HEAD + '{color:#9ab0d9;}',
      'html.light ' + HEAD + '{color:#475569;}',
      'html:not(.light) ' + SEP + ',html.dark ' + SEP + '{border:0;border-top:1px solid rgba(147,183,255,0.12);}',
      'html.light ' + SEP + '{border:0;border-top:1px solid rgba(15,23,42,0.08);}',
      'html:not(.light) ' + IT + ':focus-visible,html.dark ' + IT + ':focus-visible{outline:2px solid var(--aero-accent,#7da6ff);outline-offset:-2px;box-shadow:none;}',
      'html.light ' + IT + ':focus-visible{outline:2px solid var(--aero-accent,#0284c7);outline-offset:-2px;box-shadow:none;}',
      '@media (prefers-reduced-motion:no-preference){',
      IT + '{transition:background-color 140ms cubic-bezier(.22,1,.36,1),border-color 140ms cubic-bezier(.22,1,.36,1),transform 140ms cubic-bezier(.22,1,.36,1),opacity 140ms cubic-bezier(.22,1,.36,1);}',
      IT + '::before{transition:opacity 140ms cubic-bezier(.22,1,.36,1),transform 140ms cubic-bezier(.22,1,.36,1);}',
      '}',
      '@media (prefers-reduced-motion:reduce){',
      IT + ',' + IT + '::before{transition:none!important;transform:none!important;}',
      '}'
    ].join('\n');
  }

  function injectStyles() {
    if (document.getElementById(STYLE_ID)) return;
    var st = document.createElement('style');
    st.id = STYLE_ID;
    st.textContent = buildStyles();
    (document.head || document.documentElement).appendChild(st);
  }

  function normalizeConvPath(raw) {
    if (typeof raw !== 'string' || !raw) return '';
    var s = raw.replace(/^\s+|\s+$/g, '');
    if (!s) return '';
    var proto = s.indexOf('://');
    if (proto !== -1) {
      var slash = s.indexOf('/', proto + 3);
      s = slash === -1 ? '' : s.slice(slash);
    }
    var m = CONV_RE.exec(s);
    return m ? ('/c/' + m[1]) : '';
  }

  function getCurrentConvPath() {
    try { return normalizeConvPath(window.location ? window.location.pathname : ''); } catch (_) { return ''; }
  }

  function hasActiveMarker(el) {
    if (!el || !el.getAttribute) return false;
    return el.getAttribute('aria-current') === 'page' ||
      el.getAttribute('aria-selected') === 'true' ||
      el.getAttribute('data-active') === 'true' ||
      el.getAttribute('data-selected') === 'true';
  }

  function isExcludedItem(el, sidebar) {
    if (!el || el.nodeType !== 1) return true;
    if (el.matches && el.matches(EXCLUDE_SEL)) return true;
    if (el.closest && el.closest('.sidebar-product-name-button')) return true;
    var p = el.parentElement;
    while (p && p !== sidebar) {
      if (p.getAttribute && p.getAttribute(ITEM_ATTR) === '1') return true;
      p = p.parentElement;
    }
    return el.tagName !== 'A' && !!el.querySelectorAll && el.querySelectorAll('a[href^="/c/"]').length > 1;
  }

  function isItemActive(el, curPath) {
    if (hasActiveMarker(el)) return true;
    var href = el.getAttribute ? el.getAttribute('href') : '';
    if (!href && el.querySelector) {
      var innerLink = el.querySelector('a[href^="/c/"]');
      if (innerLink) {
        if (hasActiveMarker(innerLink)) return true;
        href = innerLink.getAttribute('href') || '';
      }
    }
    return !!(curPath && href && normalizeConvPath(href) === curPath);
  }

  function syncSidebar(sidebar, curPath) {
    var count = 0;
    var nodes = sidebar.querySelectorAll(ITEM_SEL);
    for (var i = 0; i < nodes.length; i++) {
      var el = nodes[i];
      if (isExcludedItem(el, sidebar)) {
        if (el.hasAttribute(ITEM_ATTR)) el.removeAttribute(ITEM_ATTR);
        if (el.hasAttribute(ACTIVE_ATTR)) el.removeAttribute(ACTIVE_ATTR);
        continue;
      }
      if (el.getAttribute(ITEM_ATTR) !== '1') el.setAttribute(ITEM_ATTR, '1');
      if (isItemActive(el, curPath)) {
        if (el.getAttribute(ACTIVE_ATTR) !== '1') el.setAttribute(ACTIVE_ATTR, '1');
      } else if (el.hasAttribute(ACTIVE_ATTR)) {
        el.removeAttribute(ACTIVE_ATTR);
      }
      count++;
    }
    return count;
  }

  function rootsMatch(list) {
    if (watchingFallback || list.length !== observedRoots.length) return false;
    for (var i = 0; i < list.length; i++) {
      if (list[i] !== observedRoots[i]) return false;
    }
    return true;
  }

  function attachObserver(sidebars) {
    if (document.visibilityState === 'hidden' || typeof window.MutationObserver !== 'function') return;
    if (!observer) observer = new MutationObserver(function () { scheduleSync(); });
    if (sidebars && sidebars.length) {
      if (rootsMatch(sidebars)) return;
      try { observer.disconnect(); } catch (_) {}
      observedRoots = [];
      watchingFallback = false;
      for (var i = 0; i < sidebars.length; i++) {
        try {
          observer.observe(sidebars[i], SIDEBAR_OBS_OPTS);
          observedRoots.push(sidebars[i]);
        } catch (_) {}
      }
    } else if (document.body && !watchingFallback) {
      try { observer.disconnect(); } catch (_) {}
      observedRoots = [];
      watchingFallback = true;
      try { observer.observe(document.body, { childList: true }); } catch (_) {}
      var appRoot = document.getElementById('root');
      if (appRoot) {
        try { observer.observe(appRoot, { childList: true, subtree: true }); } catch (_) {}
      }
    }
  }

  function syncNow() {
    rafId = 0;
    if (document.visibilityState === 'hidden' || !document.body) return;
    var sidebars = document.querySelectorAll(SIDEBAR_SEL);
    var curPath = getCurrentConvPath();
    var total = 0;
    for (var i = 0; i < sidebars.length; i++) total += syncSidebar(sidebars[i], curPath);
    taggedCount = total;
    attachObserver(sidebars);
  }

  function scheduleSync() {
    if (document.visibilityState === 'hidden') return;
    if (!rafId) rafId = window.requestAnimationFrame(syncNow);
  }

  function getCount() { return taggedCount; }

  function onClickCapture(ev) {
    var target = ev && ev.target;
    if (!target || !target.closest) return;
    var item = target.closest('[' + ITEM_ATTR + '="1"]');
    if (!item) return;
    var innerBtn = target.closest('button');
    if (innerBtn && innerBtn !== item) return;
    try {
      if (window.__agHaptics && typeof window.__agHaptics.trigger === 'function') window.__agHaptics.trigger('tick');
    } catch (_) {}
    scheduleSync();
  }

  function onVisibilityChange() {
    if (document.visibilityState === 'hidden') {
      if (rafId) { window.cancelAnimationFrame(rafId); rafId = 0; }
      if (observer) { try { observer.disconnect(); } catch (_) {} }
      observedRoots = [];
      watchingFallback = false;
      return;
    }
    scheduleSync();
  }

  injectStyles();
  document.addEventListener('click', onClickCapture, { capture: true, passive: true });
  document.addEventListener('visibilitychange', onVisibilityChange, { passive: true });
  window.addEventListener('popstate', scheduleSync, { passive: true });
  window.addEventListener('hashchange', scheduleSync, { passive: true });
  if (document.readyState === 'loading' || !document.body) {
    document.addEventListener('DOMContentLoaded', scheduleSync, { once: true, passive: true });
  } else {
    scheduleSync();
  }

  window.__agSidebarPolish = {
    installed: true,
    refresh: scheduleSync,
    getActivePath: getCurrentConvPath,
    getTaggedCount: getCount
  };
})();

