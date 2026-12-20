/**
 * patches/scroll_fab.js - UX-03 + UX-28 Floating Scroll-to-Bottom FAB & Stream Activity Lock:
 *   - Tracks active vertical chat scroller via capture-phase passive scroll listener
 *   - Hysteresis reveal (>280px) & hide (<=160px) batched in requestAnimationFrame
 *   - Detects incoming streaming content while scrolled up -> pulsing live activity dot on FAB
 *   - Never fights user upward scrolling; clears live badge on tap or manual scroll-to-bottom
 *   - Safe-area + composer-aware placement; dark & light frosted glass + reduced-motion safe
 */
(function () {
  'use strict';
  if (window.__AG_SCROLL_FAB__) return;
  window.__AG_SCROLL_FAB__ = true;

  var STYLE_ID = 'aero-scroll-fab-style';
  var FAB_ID = 'aero-scroll-fab';
  var SHOW_THRESHOLD = 280;
  var HIDE_THRESHOLD = 160;
  var MIN_CLIENT_HEIGHT = 200;
  var MIN_SCROLL_RANGE = 160;
  var GROWTH_DELTA_PX = 24;
  var EXCLUDE_SEL = [
    'aside', '[data-sidebar]', 'pre', 'code', '.monaco-editor', '.xterm', '.cm-editor',
    '[role="menu"]', '[role="listbox"]', '[role="dialog"]',
    '#aero-steps-card', '#aero-steps-list', '#aero-toast'
  ].join(',');
  var COMPOSER_SEL = '.surface-composer,.surface-composer-card';
  var COMPOSER_FALLBACK_SEL = '[data-lexical-editor],footer textarea,form textarea';

  var activeEl = null;
  var candidateEl = null;
  var fabEl = null;
  var dotEl = null;
  var isShown = false;
  var hasUnread = false;
  var lastScrollHeight = 0;
  var rafId = 0;
  var needBottomUpdate = true;
  var mo = null;

  function buildStyles() {
    return [
      '#aero-scroll-fab{position:fixed;right:max(14px,env(safe-area-inset-right));bottom:var(--aero-fab-bottom,calc(max(16px,env(safe-area-inset-bottom)) + 84px));z-index:var(--aero-z-fab,2147482980);width:42px;height:42px;padding:0;margin:0;border-radius:999px;box-sizing:border-box;display:inline-flex;align-items:center;justify-content:center;cursor:pointer;touch-action:manipulation;-webkit-tap-highlight-color:transparent;user-select:none;-webkit-user-select:none;pointer-events:none;opacity:0;transform:translate3d(0,10px,0) scale(0.9);will-change:opacity,transform;}',
      '#aero-scroll-fab svg{display:block;width:18px;height:18px;pointer-events:none;}',
      '#aero-scroll-fab.ag-show{pointer-events:auto;opacity:1;transform:translate3d(0,0,0) scale(1);}',
      '#aero-scroll-fab .aero-fab-dot{position:absolute;top:-2px;right:-2px;width:10px;height:10px;border-radius:999px;opacity:0;transform:scale(0.5);pointer-events:none;box-sizing:border-box;}',
      '#aero-scroll-fab.ag-unread .aero-fab-dot{opacity:1;transform:scale(1);}',
      '@keyframes aeroFabPulse{0%,100%{transform:scale(1);opacity:1;}50%{transform:scale(1.28);opacity:0.72;}}',
      'html:not(.light) #aero-scroll-fab,html.dark #aero-scroll-fab{background:rgba(15,23,44,0.86);color:#edf3ff;border:1px solid rgba(147,183,255,0.32);box-shadow:0 8px 24px rgba(4,8,20,0.48),inset 0 1px 0 rgba(255,255,255,0.14);backdrop-filter:blur(14px) saturate(142%);-webkit-backdrop-filter:blur(14px) saturate(142%);}',
      'html:not(.light) #aero-scroll-fab.ag-unread,html.dark #aero-scroll-fab.ag-unread{border-color:var(--aero-accent,#7da6ff);box-shadow:0 8px 26px rgba(4,8,20,0.56),0 0 12px var(--aero-accent-glow,rgba(125,166,255,0.38));}',
      'html:not(.light) #aero-scroll-fab .aero-fab-dot,html.dark #aero-scroll-fab .aero-fab-dot{background:var(--aero-accent,#7da6ff);border:2px solid #0b1020;box-shadow:0 0 8px var(--aero-accent-glow,rgba(125,166,255,0.85));}',
      'html:not(.light) #aero-scroll-fab.ag-show:active,html.dark #aero-scroll-fab.ag-show:active{background:rgba(24,36,68,0.94);border-color:rgba(147,183,255,0.52);transform:translate3d(0,0,0) scale(0.94);}',
      'html:not(.light) #aero-scroll-fab:focus-visible,html.dark #aero-scroll-fab:focus-visible{outline:none;box-shadow:0 0 0 2px var(--aero-accent,#7da6ff)!important;}',
      'html.light #aero-scroll-fab{background:rgba(255,255,255,0.90);color:#0f172a;border:1px solid rgba(15,23,42,0.14);box-shadow:0 6px 20px rgba(15,23,42,0.14),inset 0 1px 0 rgba(255,255,255,0.94);backdrop-filter:blur(14px) saturate(142%);-webkit-backdrop-filter:blur(14px) saturate(142%);}',
      'html.light #aero-scroll-fab.ag-unread{border-color:var(--aero-accent,#0284c7);box-shadow:0 6px 22px rgba(2,132,199,0.22);}',
      'html.light #aero-scroll-fab .aero-fab-dot{background:var(--aero-accent,#0284c7);border:2px solid #ffffff;}',
      'html.light #aero-scroll-fab.ag-show:active{background:rgba(241,245,249,0.96);border-color:rgba(15,23,42,0.24);transform:translate3d(0,0,0) scale(0.94);}',
      'html.light #aero-scroll-fab:focus-visible{outline:none;box-shadow:0 0 0 2px var(--aero-accent,#0284c7)!important;}',
      '@media (prefers-reduced-motion:no-preference){#aero-scroll-fab{transition:opacity 160ms cubic-bezier(.22,1,.36,1),transform 180ms cubic-bezier(.22,1,.36,1),border-color 160ms ease;}#aero-scroll-fab .aero-fab-dot{transition:opacity 150ms ease,transform 150ms ease;}#aero-scroll-fab.ag-unread .aero-fab-dot{animation:aeroFabPulse 1.5s ease-in-out infinite;}}',
      '@media (prefers-reduced-motion:reduce){#aero-scroll-fab,#aero-scroll-fab .aero-fab-dot{transition:none!important;animation:none!important;}}'
    ].join('\n');
  }

  function injectStyles() {
    if (document.getElementById(STYLE_ID)) return;
    var st = document.createElement('style');
    st.id = STYLE_ID;
    st.textContent = buildStyles();
    (document.head || document.documentElement).appendChild(st);
  }

  function createChevronIcon() {
    var ns = 'http://www.w3.org/2000/svg', svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('width', '18'); svg.setAttribute('height', '18');
    svg.setAttribute('fill', 'none'); svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '2.2'); svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round'); svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('focusable', 'false');
    var path = document.createElementNS(ns, 'path'); path.setAttribute('d', 'M6 9l6 6 6-6');
    svg.appendChild(path);
    return svg;
  }

  function triggerLightHaptic() {
    try { if (window.__agHaptics && typeof window.__agHaptics.trigger === 'function') window.__agHaptics.trigger('light'); } catch (_) {}
  }

  function prefersReducedMotion() {
    try { return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches); } catch (_) { return false; }
  }

  function setUnread(flag) {
    var next = !!flag;
    if (next === hasUnread) return;
    hasUnread = next;
    if (!fabEl) return;
    fabEl.classList.toggle('ag-unread', next);
    fabEl.setAttribute('aria-label', next ? 'New activity below, scroll to bottom' : 'Scroll to bottom');
    fabEl.setAttribute('title', next ? 'New activity — scroll to bottom' : 'Scroll to bottom');
  }

  function setVisible(show) {
    if (!fabEl) return;
    var next = !!show;
    if (!next) setUnread(false);
    if (next === isShown) return;
    isShown = next;
    if (next) {
      fabEl.classList.add('ag-show');
      fabEl.setAttribute('aria-hidden', 'false');
      fabEl.setAttribute('tabindex', '0');
    } else {
      fabEl.classList.remove('ag-show');
      fabEl.setAttribute('aria-hidden', 'true');
      fabEl.setAttribute('tabindex', '-1');
    }
  }

  function isExcludedElement(el) {
    if (!el || el.nodeType !== 1 || el.isConnected === false) return true;
    if (el === document.documentElement || el === document.body) return true;
    try {
      if (el.matches && el.matches(EXCLUDE_SEL)) return true;
      if (el.closest && el.closest(EXCLUDE_SEL)) return true;
    } catch (_) { return true; }
    return false;
  }

  function isValidChatScroller(el) {
    if (isExcludedElement(el)) return false;
    var ch = el.clientHeight;
    var sh = el.scrollHeight;
    if (ch < MIN_CLIENT_HEIGHT || (sh - ch) < MIN_SCROLL_RANGE) return false;
    try {
      var cs = window.getComputedStyle(el);
      var oy = cs ? cs.overflowY : '';
      if (oy !== 'auto' && oy !== 'scroll' && oy !== 'overlay') return false;
    } catch (_) { return false; }
    return true;
  }

  function detachObserver() {
    if (mo) { try { mo.disconnect(); } catch (_) {} mo = null; }
  }

  function attachObserver(el) {
    detachObserver();
    if (!el || typeof MutationObserver !== 'function' || document.visibilityState === 'hidden') return;
    try {
      mo = new MutationObserver(function () {
        if (!activeEl || !activeEl.isConnected || document.visibilityState === 'hidden') return;
        if (!isShown) { lastScrollHeight = activeEl.scrollHeight; return; }
        scheduleEval(false);
      });
      mo.observe(el, { childList: true, subtree: true, characterData: true });
    } catch (_) { mo = null; }
  }

  function setActiveScroller(el) {
    if (el === activeEl) return;
    activeEl = el;
    lastScrollHeight = el ? el.scrollHeight : 0;
    setUnread(false);
    if (el) attachObserver(el); else detachObserver();
  }

  function findComposerElement() {
    var el = document.querySelector(COMPOSER_SEL);
    if (el) return el;
    var fb = document.querySelector(COMPOSER_FALLBACK_SEL);
    if (!fb) return null;
    try {
      return (fb.closest && fb.closest('.surface-composer,.surface-composer-card,form,footer')) || fb;
    } catch (_) { return fb; }
  }

  function updateFabBottom() {
    if (!fabEl) return;
    var composer = findComposerElement();
    if (!composer || composer.isConnected === false) {
      fabEl.style.removeProperty('--aero-fab-bottom');
      return;
    }
    var rect = composer.getBoundingClientRect();
    var vh = window.innerHeight || 0;
    if (!rect || rect.height <= 0 || rect.top <= 0 || rect.top >= vh) {
      fabEl.style.removeProperty('--aero-fab-bottom');
      return;
    }
    var bottomPx = Math.max(16, Math.round(vh - rect.top + 12));
    if (bottomPx < vh - 80) {
      fabEl.style.setProperty('--aero-fab-bottom', bottomPx + 'px');
    } else {
      fabEl.style.removeProperty('--aero-fab-bottom');
    }
  }

  function evaluateFrame() {
    rafId = 0;
    var cand = candidateEl;
    candidateEl = null;

    if (cand && cand !== activeEl && isValidChatScroller(cand)) {
      setActiveScroller(cand);
    }

    if (activeEl) {
      if (!activeEl.isConnected || activeEl.clientHeight < MIN_CLIENT_HEIGHT ||
          (activeEl.scrollHeight - activeEl.clientHeight) < MIN_SCROLL_RANGE) {
        setActiveScroller(null);
      }
    }

    if (needBottomUpdate) {
      needBottomUpdate = false;
      updateFabBottom();
    }

    if (!activeEl) {
      setVisible(false);
      return;
    }

    var sh = activeEl.scrollHeight;
    var dist = sh - activeEl.clientHeight - activeEl.scrollTop;
    if (!isShown && dist > SHOW_THRESHOLD) {
      updateFabBottom();
      setVisible(true);
      lastScrollHeight = sh;
    } else if (isShown && dist <= HIDE_THRESHOLD) {
      setVisible(false);
      lastScrollHeight = sh;
    } else if (isShown) {
      if (sh - lastScrollHeight >= GROWTH_DELTA_PX) {
        setUnread(true);
      }
      lastScrollHeight = sh;
    } else {
      lastScrollHeight = sh;
    }
  }

  function scheduleEval(refreshBottom) {
    if (refreshBottom) needBottomUpdate = true;
    if (document.visibilityState === 'hidden' || rafId) return;
    rafId = window.requestAnimationFrame(evaluateFrame);
  }

  function onVisibilityChange() {
    if (document.visibilityState === 'hidden') {
      if (rafId) { window.cancelAnimationFrame(rafId); rafId = 0; }
      detachObserver();
      if (activeEl && !activeEl.isConnected) setActiveScroller(null);
      if (candidateEl && !candidateEl.isConnected) candidateEl = null;
      return;
    }
    if (activeEl && activeEl.isConnected) attachObserver(activeEl);
    scheduleEval(true);
  }

  function onScroll(ev) {
    var target = ev && ev.target;
    if (target && target.nodeType === 1) candidateEl = target;
    scheduleEval(false);
  }

  function onViewportChange() {
    scheduleEval(true);
  }

  function onFabClick(ev) {
    if (ev && typeof ev.stopPropagation === 'function') ev.stopPropagation();
    if (!activeEl || !activeEl.isConnected) {
      setActiveScroller(null);
      setVisible(false);
      return;
    }
    triggerLightHaptic();
    setUnread(false);
    var el = activeEl;
    var reduced = prefersReducedMotion();
    try {
      if (typeof el.scrollTo === 'function') {
        el.scrollTo({ top: el.scrollHeight, behavior: reduced ? 'auto' : 'smooth' });
      } else {
        el.scrollTop = el.scrollHeight;
      }
    } catch (_) {
      el.scrollTop = el.scrollHeight;
    }
    lastScrollHeight = el.scrollHeight;
    scheduleEval(false);
  }

  function mountFab() {
    if (document.getElementById(FAB_ID) || !document.body) return;
    var btn = document.createElement('button');
    btn.id = FAB_ID;
    btn.type = 'button';
    btn.setAttribute('aria-label', 'Scroll to bottom');
    btn.setAttribute('title', 'Scroll to bottom');
    btn.setAttribute('aria-hidden', 'true');
    btn.setAttribute('tabindex', '-1');
    btn.appendChild(createChevronIcon());
    dotEl = document.createElement('span');
    dotEl.className = 'aero-fab-dot';
    dotEl.setAttribute('aria-hidden', 'true');
    btn.appendChild(dotEl);
    btn.addEventListener('click', onFabClick);
    document.body.appendChild(btn);
    fabEl = btn;
    scheduleEval(true);
  }

  function init() {
    injectStyles();
    if (document.readyState === 'loading' || !document.body) {
      document.addEventListener('DOMContentLoaded', mountFab, { once: true, passive: true });
    } else {
      mountFab();
    }
    document.addEventListener('scroll', onScroll, { capture: true, passive: true });
    document.addEventListener('visibilitychange', onVisibilityChange, { passive: true });
    window.addEventListener('resize', onViewportChange, { passive: true });
    window.addEventListener('popstate', onViewportChange, { passive: true });
    if (window.visualViewport && typeof window.visualViewport.addEventListener === 'function') {
      window.visualViewport.addEventListener('resize', onViewportChange, { passive: true });
    }
  }

  init();

  window.__agScrollFab = {
    installed: true,
    styleId: STYLE_ID,
    fabId: FAB_ID,
    showThreshold: SHOW_THRESHOLD,
    hideThreshold: HIDE_THRESHOLD,
    hasUnread: function () { return hasUnread; }
  };
})();

