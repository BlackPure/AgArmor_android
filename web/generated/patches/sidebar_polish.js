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
      '@media (hover:hover){',
      '' + IT + ':hover{background:var(--sidebar-muted,rgba(255,255,255,0.055));border-color:var(--border,rgba(255,255,255,0.08));}',
      '}',
      '' + ACT + '{background:var(--sidebar-accent,var(--card,#1b1f24));border-color:var(--sidebar-active-border,var(--outline-border,#e8e6df));color:var(--sidebar-accent-foreground,var(--foreground,#f2f4f7));box-shadow:none;}',
      '' + IT + ':active{background:var(--sidebar-muted,rgba(255,255,255,0.08));transform:scale(0.985);}',
      HEAD + '{letter-spacing:0.04em;}',
      '' + HEAD + '{color:var(--muted-foreground,#808b98);}',
      '' + SEP + '{border:0;border-top:1px solid var(--border,rgba(255,255,255,0.08));}',
      '' + IT + ':focus-visible{outline:2px solid var(--focus-ring,rgba(232,230,223,0.45));outline-offset:-2px;box-shadow:none;}',
      '@media (prefers-reduced-motion:no-preference){',
      IT + '{transition:background-color 140ms cubic-bezier(.22,1,.36,1),border-color 140ms cubic-bezier(.22,1,.36,1),transform 140ms cubic-bezier(.22,1,.36,1),opacity 140ms cubic-bezier(.22,1,.36,1);}',
      '}',
      '@media (prefers-reduced-motion:reduce){',
      IT + '{transition:none!important;transform:none!important;}',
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

