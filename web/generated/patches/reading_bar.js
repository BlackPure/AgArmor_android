/**
 * patches/reading_bar.js - UX-13 Reading Progress Hairline & Top Header Depth:
 *   - 2px frosted gradient scroll-progress hairline + soft top-edge scroll-depth veil
 *   - 60fps transform: scaleX(...) updates batched in requestAnimationFrame
 *   - Auto-fades on idle; dark & light palettes + safe-area + reduced-motion
 */
(function () {
  'use strict';
  if (window.__AG_READING_BAR__) return;
  window.__AG_READING_BAR__ = true;

  var STYLE_ID = 'aero-reading-bar-style', BAR_ID = 'aero-reading-bar';
  var FILL_ID = 'aero-reading-bar-fill', DEPTH_ID = 'aero-reading-bar-depth';
  var MIN_CLIENT_HEIGHT = 200, MIN_SCROLL_RANGE = 160;
  var DEPTH_SHOW_PX = 12, DEPTH_HIDE_PX = 4, IDLE_MS = 1100;
  var EXCLUDE_SEL = [
    'aside', '[data-sidebar]', 'pre', 'code', '.monaco-editor', '.xterm', '.cm-editor',
    '[role="menu"]', '[role="listbox"]', '[role="dialog"]',
    '#aero-steps-card', '#aero-steps-list', '#aero-toast',
    '#aero-sheet-overlay', '#aero-chat-search'
  ].join(',');

  var activeEl = null, candidateEl = null, barEl = null, fillEl = null, depthEl = null;
  var rafId = 0, idleTimer = 0, pendingReveal = false;
  var currentProgress = 0, barVisible = false, depthActive = false;

  function buildStyles() {
    return [
      '#aero-reading-bar{position:fixed;top:env(safe-area-inset-top,0px);left:0;right:0;height:2px;opacity:0;pointer-events:none;z-index:var(--aero-z-reading-bar,2147482988);}',
      '#aero-reading-bar.ag-active{opacity:1;}',
      '#aero-reading-bar-fill{width:100%;height:100%;transform-origin:left center;transform:scaleX(0);pointer-events:none;}',
      '#aero-reading-bar-depth{position:fixed;top:env(safe-area-inset-top,0px);left:0;right:0;height:18px;opacity:0;pointer-events:none;box-sizing:border-box;z-index:var(--aero-z-reading-bar,2147482988);}',
      '#aero-reading-bar-depth.ag-depth{opacity:1;}',
      'html:not(.light) #aero-reading-bar-fill,html.dark #aero-reading-bar-fill{background:linear-gradient(90deg,#7da6ff 0%,#ae9aff 52%,#f2a6c8 100%);box-shadow:0 0 8px rgba(125,166,255,0.45);}',
      'html:not(.light) #aero-reading-bar-depth,html.dark #aero-reading-bar-depth{background:linear-gradient(180deg,rgba(11,16,32,0.58) 0%,rgba(11,16,32,0.18) 58%,rgba(11,16,32,0) 100%);border-top:1px solid rgba(147,183,255,0.14);}',
      'html.light #aero-reading-bar-fill{background:linear-gradient(90deg,#0284c7 0%,#6366f1 55%,#ec4899 100%);box-shadow:0 0 6px rgba(2,132,199,0.28);}',
      'html.light #aero-reading-bar-depth{background:linear-gradient(180deg,rgba(255,255,255,0.78) 0%,rgba(255,255,255,0.24) 58%,rgba(255,255,255,0) 100%);border-top:1px solid rgba(15,23,42,0.08);}',
      '@media (prefers-reduced-motion:no-preference){#aero-reading-bar,#aero-reading-bar-depth{transition:opacity 240ms cubic-bezier(.22,1,.36,1);}#aero-reading-bar-fill{transition:transform 80ms linear;}}',
      '@media (prefers-reduced-motion:reduce){#aero-reading-bar,#aero-reading-bar-depth,#aero-reading-bar-fill{transition:none !important;}}'
    ].join('\n');
  }

  function injectStyles() {
    if (document.getElementById(STYLE_ID)) return;
    var st = document.createElement('style');
    st.id = STYLE_ID;
    st.textContent = buildStyles();
    (document.head || document.documentElement).appendChild(st);
  }

  function clamp01(v) {
    if (v <= 0 || v !== v) return 0;
    return v >= 1 ? 1 : v;
  }

  function clearIdleTimer() {
    if (idleTimer) { window.clearTimeout(idleTimer); idleTimer = 0; }
  }

  function setBarActive(active) {
    barVisible = !!active;
    if (!barEl) return;
    if (barVisible) barEl.classList.add('ag-active');
    else barEl.classList.remove('ag-active');
  }

  function setDepthActive(active) {
    depthActive = !!active;
    if (!depthEl) return;
    if (depthActive) depthEl.classList.add('ag-depth');
    else depthEl.classList.remove('ag-depth');
  }

  function applyProgress(p) {
    currentProgress = clamp01(p);
    if (fillEl) fillEl.style.transform = 'scaleX(' + currentProgress.toFixed(4) + ')';
  }

  function scheduleIdleFade() {
    clearIdleTimer();
    idleTimer = window.setTimeout(function () {
      idleTimer = 0;
      setBarActive(false);
    }, IDLE_MS);
  }

  function hide() {
    clearIdleTimer();
    if (rafId) { window.cancelAnimationFrame(rafId); rafId = 0; }
    pendingReveal = false;
    setBarActive(false);
    setDepthActive(false);
  }

  function isExcludedElement(el) {
    if (!el || el.nodeType !== 1 || el.isConnected === false) return true;
    if (el === document.documentElement || el === document.body) return true;
    try {
      if (el.matches && el.matches(EXCLUDE_SEL)) return true;
      if (el.closest && el.closest(EXCLUDE_SEL)) return true;
    } catch (_) {
      return true;
    }
    return false;
  }

  function isValidChatScroller(el) {
    if (isExcludedElement(el)) return false;
    var ch = el.clientHeight, sh = el.scrollHeight;
    if (ch < MIN_CLIENT_HEIGHT || (sh - ch) < MIN_SCROLL_RANGE) return false;
    try {
      var cs = window.getComputedStyle(el);
      var oy = cs ? cs.overflowY : '';
      return oy === 'auto' || oy === 'scroll' || oy === 'overlay';
    } catch (_) {
      return false;
    }
  }

  function evaluateFrame(reveal) {
    rafId = 0;
    var shouldReveal = !!reveal || pendingReveal;
    pendingReveal = false;
    if (document.visibilityState === 'hidden') { hide(); return; }

    var cand = candidateEl;
    candidateEl = null;
    if (cand && cand !== activeEl && isValidChatScroller(cand)) activeEl = cand;

    if (activeEl) {
      var ch = activeEl.clientHeight, sh = activeEl.scrollHeight;
      if (!activeEl.isConnected || ch < MIN_CLIENT_HEIGHT || (sh - ch) < MIN_SCROLL_RANGE) {
        activeEl = null;
      }
    }

    if (!activeEl) { applyProgress(0); hide(); return; }

    var maxScroll = activeEl.scrollHeight - activeEl.clientHeight;
    var top = activeEl.scrollTop;
    applyProgress(maxScroll > 0 ? (top / maxScroll) : 0);

    if (!depthActive && top > DEPTH_SHOW_PX) setDepthActive(true);
    else if (depthActive && top <= DEPTH_HIDE_PX) setDepthActive(false);

    if (shouldReveal) {
      setBarActive(true);
      scheduleIdleFade();
    }
  }

  function scheduleEval(reveal) {
    if (reveal) pendingReveal = true;
    if (rafId) return;
    rafId = window.requestAnimationFrame(function () { evaluateFrame(false); });
  }

  function onScroll(ev) {
    var target = ev && ev.target;
    if (!target || target.nodeType !== 1) return;
    if (target !== activeEl) {
      if (!isValidChatScroller(target)) return;
      candidateEl = target;
    }
    scheduleEval(true);
  }

  function onViewportChange() { scheduleEval(false); }

  function onVisibilityChange() {
    if (document.visibilityState === 'hidden') hide();
    else scheduleEval(false);
  }

  function mountDom() {
    if (!document.body) return;
    depthEl = document.getElementById(DEPTH_ID);
    if (!depthEl) {
      depthEl = document.createElement('div');
      depthEl.id = DEPTH_ID;
      depthEl.setAttribute('aria-hidden', 'true');
      document.body.appendChild(depthEl);
    }
    barEl = document.getElementById(BAR_ID);
    if (barEl) {
      fillEl = document.getElementById(FILL_ID);
    } else {
      barEl = document.createElement('div');
      barEl.id = BAR_ID;
      barEl.setAttribute('aria-hidden', 'true');
      fillEl = document.createElement('div');
      fillEl.id = FILL_ID;
      barEl.appendChild(fillEl);
      document.body.appendChild(barEl);
    }
  }

  function refresh() {
    if (rafId) { window.cancelAnimationFrame(rafId); rafId = 0; }
    evaluateFrame(false);
    return currentProgress;
  }

  function init() {
    try {
      injectStyles();
      if (document.readyState === 'loading' || !document.body) {
        document.addEventListener('DOMContentLoaded', mountDom, { once: true, passive: true });
      } else {
        mountDom();
      }
      document.addEventListener('scroll', onScroll, { capture: true, passive: true });
      window.addEventListener('resize', onViewportChange, { passive: true });
      window.addEventListener('popstate', onViewportChange, { passive: true });
      document.addEventListener('visibilitychange', onVisibilityChange, { passive: true });
      if (window.visualViewport && typeof window.visualViewport.addEventListener === 'function') {
        window.visualViewport.addEventListener('resize', onViewportChange, { passive: true });
      }
    } catch (_) {}
  }

  init();

  window.__agReadingBar = {
    installed: true,
    getProgress: function () { return currentProgress; },
    isVisible: function () { return barVisible; },
    isDepthActive: function () { return depthActive; },
    refresh: refresh,
    hide: hide
  };
})();

