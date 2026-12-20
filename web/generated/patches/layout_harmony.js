/**
 * patches/layout_harmony.js - UX-11 Cross-Patch Mobile Layout Harmony & Z-Index Audit:
 *   - Unifies safe-area inset tokens and z-index ladder (--aero-z-*) across all Aero overlays
 *   - Prevents 360px-430px overlap between #aero-steps-card, #aero-conn-pill, and #aero-toast
 *   - Single rAF-batched MutationObserver on body direct children + watched overlay classes
 *   - Pure ES5, passive listeners, dark/light haptic ack parity, Mali GPU safe
 */
(function () {
  'use strict';
  if (window.__AG_LAYOUT_HARMONY__) return;
  window.__AG_LAYOUT_HARMONY__ = true;

  var STYLE_ID = 'aero-layout-harmony-style';
  var GAP_PX = 8, FALLBACK_TOP_PX = 88, FALLBACK_CONN_H = 34;
  var Z_SCALE = {
    chips: 19, composerMeta: 20, fab: 2147482980,
    swipeTrail: 2147482984, swipePill: 2147482985, swipeHint: 2147482986,
    readingBar: 2147482988,
    conn: 2147482989, pill: 2147482990, search: 2147482992, toast: 2147482995,
    steps: 2147482998, sheet: 2147483000, lightbox: 2147483005
  };
  var WATCH_IDS = {
    'aero-steps-card': true, 'aero-conn-pill': true,
    'aero-toast': true, 'aero-sheet-overlay': true
  };
  var observer = null, observedEls = {}, rafId = 0, pendingForce = false, lastStateKey = '';

  function buildStyles() {
    return [
      ':root{--aero-safe-top:max(10px,env(safe-area-inset-top));--aero-safe-right:max(12px,env(safe-area-inset-right));--aero-safe-bottom:max(12px,env(safe-area-inset-bottom));--aero-safe-left:max(12px,env(safe-area-inset-left));--aero-z-chips:19;--aero-z-composer-meta:20;--aero-z-fab:2147482980;--aero-z-swipe-trail:2147482984;--aero-z-swipe-pill:2147482985;--aero-z-swipe-hint:2147482986;--aero-z-reading-bar:2147482988;--aero-z-conn:2147482989;--aero-z-pill:2147482990;--aero-z-search:2147482992;--aero-z-toast:2147482995;--aero-z-steps:2147482998;--aero-z-sheet:2147483000;--aero-z-lightbox:2147483005;}',
      'html:not(.light),html.dark{--aero-harmony-bg:#0b1020;--aero-harmony-border:rgba(147,183,255,0.22);--aero-harmony-accent:#7da6ff;--aero-harmony-lavender:#ae9aff;--aero-harmony-rose:#f2a6c8;}',
      'html.light{--aero-harmony-fg:#0f172a;--aero-harmony-muted:#475569;--aero-harmony-border:rgba(15,23,42,0.12);--aero-harmony-accent:#0284c7;}',
      '#aero-quick-chips{z-index:var(--aero-z-chips);max-width:100%;box-sizing:border-box;}',
      '#aero-composer-meta{z-index:var(--aero-z-composer-meta);max-width:100%;box-sizing:border-box;}',
      '#aero-scroll-fab{z-index:var(--aero-z-fab);}#aero-swipe-trail{z-index:var(--aero-z-swipe-trail);}',
      '#aero-swipe-pill{z-index:var(--aero-z-swipe-pill);}#aero-swipe-hint{z-index:var(--aero-z-swipe-hint);}',
      '#aero-reading-bar,#aero-reading-bar-depth{z-index:var(--aero-z-reading-bar);}',
      '#aero-conn-pill{top:var(--aero-conn-top,calc(var(--aero-safe-top) + 38px));z-index:var(--aero-z-conn);}',
      '#aero-pill{top:var(--aero-safe-top);z-index:var(--aero-z-pill);}',
      '#aero-chat-search{z-index:var(--aero-z-search);}',
      '#aero-toast{top:var(--aero-toast-top,calc(var(--aero-safe-top) + 38px));right:var(--aero-safe-right);z-index:var(--aero-z-toast);}',
      '#aero-steps-card{z-index:var(--aero-z-steps);}#aero-sheet-overlay{z-index:var(--aero-z-sheet);}#aero-media-lightbox{z-index:var(--aero-z-lightbox);}',
      'html:not(.light) #aero-pill.aero-haptic-ack,html.dark #aero-pill.aero-haptic-ack,html:not(.light) #aero-scroll-fab.aero-haptic-ack,html.dark #aero-scroll-fab.aero-haptic-ack{box-shadow:0 0 0 2px rgba(125,166,255,0.48),0 0 12px rgba(174,154,255,0.24);}',
      'html.light #aero-pill.aero-haptic-ack,html.light #aero-scroll-fab.aero-haptic-ack{box-shadow:0 0 0 2px rgba(2,132,199,0.40),0 0 10px rgba(2,132,199,0.18);}',
      '@media (max-width:430px){',
      '#aero-pill{max-width:calc(100vw - 104px);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;right:max(74px,calc(var(--aero-safe-right) + 62px));top:var(--aero-safe-top);z-index:var(--aero-z-pill);}',
      '#aero-conn-pill{top:var(--aero-conn-top,calc(var(--aero-safe-top) + 38px));max-width:calc(100vw - 24px);z-index:var(--aero-z-conn);}',
      '#aero-toast{top:var(--aero-toast-top,calc(var(--aero-safe-top) + 38px));right:var(--aero-safe-right);max-width:calc(100vw - 24px);z-index:var(--aero-z-toast);}',
      '#aero-steps-card{top:calc(var(--aero-safe-top) + 38px);right:var(--aero-safe-right);width:min(260px,calc(100vw - 24px));z-index:var(--aero-z-steps);}',
      '#aero-scroll-fab{right:max(14px,var(--aero-safe-right));z-index:var(--aero-z-fab);}',
      '#aero-sheet-overlay{z-index:var(--aero-z-sheet);}',
      '#aero-quick-chips{z-index:var(--aero-z-chips);max-width:100%;box-sizing:border-box;}',
      '#aero-composer-meta{z-index:var(--aero-z-composer-meta);max-width:100%;box-sizing:border-box;}}',
      '@media (prefers-reduced-motion:no-preference){#aero-toast{transition:top 160ms cubic-bezier(.22,1,.36,1);}#aero-conn-pill{transition:opacity 180ms ease,transform 180ms ease,top 160ms cubic-bezier(.22,1,.36,1);}}',
      '@media (prefers-reduced-motion:reduce){#aero-toast,#aero-conn-pill{transition:none!important;}}'
    ].join('\n');
  }

  function injectStyles() {
    if (document.getElementById(STYLE_ID)) return;
    var st = document.createElement('style');
    st.id = STYLE_ID;
    st.textContent = buildStyles();
    (document.head || document.documentElement).appendChild(st);
  }

  function hasClass(el, cls) { return !!(el && el.classList && el.classList.contains(cls)); }

  function getActiveOverlays() {
    return {
      steps: hasClass(document.getElementById('aero-steps-card'), 'ag-show'),
      conn: hasClass(document.getElementById('aero-conn-pill'), 'ag-visible'),
      toast: hasClass(document.getElementById('aero-toast'), 'show'),
      sheet: hasClass(document.getElementById('aero-sheet-overlay'), 'ag-open')
    };
  }

  function clampTop(px) {
    var vh = window.innerHeight || 0, n = Math.round(px);
    if (n < 44) n = 44;
    if (vh > 140 && n > vh - 56) n = vh - 56;
    return n;
  }

  function applyOffsets(force) {
    var root = document.documentElement;
    if (!root || !root.style) return;
    var steps = document.getElementById('aero-steps-card');
    var conn = document.getElementById('aero-conn-pill');
    var toast = document.getElementById('aero-toast');
    var sheet = document.getElementById('aero-sheet-overlay');
    var stepsVis = hasClass(steps, 'ag-show');
    var stepsCol = hasClass(steps, 'ag-collapsed');
    var connVis = hasClass(conn, 'ag-visible');
    var toastVis = hasClass(toast, 'show');
    var sheetVis = hasClass(sheet, 'ag-open');
    var key = (stepsVis ? '1' : '0') + (stepsCol ? '1' : '0') + (connVis ? '1' : '0') +
      (toastVis ? '1' : '0') + (sheetVis ? '1' : '0') + ':' + (window.innerWidth || 0);

    if (!force && key === lastStateKey) return;
    lastStateKey = key;

    if (!stepsVis && !connVis) {
      root.style.removeProperty('--aero-conn-top');
      root.style.removeProperty('--aero-toast-top');
      return;
    }

    if (stepsVis) {
      var sr = steps.getBoundingClientRect ? steps.getBoundingClientRect() : null;
      var belowSteps = (sr && sr.height > 0) ? clampTop(sr.top + sr.height + GAP_PX) : FALLBACK_TOP_PX;
      root.style.setProperty('--aero-conn-top', belowSteps + 'px');
      if (connVis) {
        var cr = conn.getBoundingClientRect ? conn.getBoundingClientRect() : null;
        var connH = (cr && cr.height > 0) ? cr.height : FALLBACK_CONN_H;
        root.style.setProperty('--aero-toast-top', clampTop(belowSteps + connH + GAP_PX) + 'px');
      } else {
        root.style.setProperty('--aero-toast-top', belowSteps + 'px');
      }
      return;
    }

    root.style.removeProperty('--aero-conn-top');
    var crOnly = conn.getBoundingClientRect ? conn.getBoundingClientRect() : null;
    var belowConn = (crOnly && crOnly.height > 0) ? clampTop(crOnly.top + crOnly.height + GAP_PX) : FALLBACK_TOP_PX;
    root.style.setProperty('--aero-toast-top', belowConn + 'px');
  }

  function flushSync() {
    rafId = 0;
    var force = pendingForce;
    pendingForce = false;
    applyOffsets(force);
  }

  function scheduleSync(force) {
    if (force) pendingForce = true;
    if (document.visibilityState === 'hidden' || rafId) return;
    rafId = window.requestAnimationFrame(flushSync);
  }

  function syncOffsets() {
    if (rafId) { window.cancelAnimationFrame(rafId); rafId = 0; }
    pendingForce = false;
    applyOffsets(true);
    return getActiveOverlays();
  }

  function watchNode(el) {
    if (!observer || !el || !el.id || !WATCH_IDS[el.id] || observedEls[el.id] === el) return;
    observedEls[el.id] = el;
    try { observer.observe(el, { attributes: true, attributeFilter: ['class'] }); } catch (_) {}
  }

  function handleMutation(m) {
    if (m.type === 'attributes') return !!(m.target && m.target.id && WATCH_IDS[m.target.id]);
    if (m.type !== 'childList') return false;
    var hit = false, i, n;
    if (m.addedNodes) {
      for (i = 0; i < m.addedNodes.length; i++) {
        n = m.addedNodes[i];
        if (n && n.nodeType === 1 && n.id && WATCH_IDS[n.id]) { watchNode(n); hit = true; }
      }
    }
    if (m.removedNodes) {
      for (i = 0; i < m.removedNodes.length; i++) {
        n = m.removedNodes[i];
        if (n && n.nodeType === 1 && n.id && WATCH_IDS[n.id]) { delete observedEls[n.id]; hit = true; }
      }
    }
    return hit;
  }

  function startObserver() {
    if (!document.body || observer || typeof window.MutationObserver !== 'function' || document.visibilityState === 'hidden') return;
    observer = new MutationObserver(function (mutations) {
      var relevant = false;
      for (var i = 0; i < mutations.length; i++) if (handleMutation(mutations[i])) relevant = true;
      if (relevant) scheduleSync(false);
    });
    try { observer.observe(document.body, { childList: true }); }
    catch (_) { observer = null; return; }
    for (var id in WATCH_IDS) if (Object.prototype.hasOwnProperty.call(WATCH_IDS, id)) watchNode(document.getElementById(id));
  }

  function pruneObserved() {
    for (var k in observedEls) {
      if (Object.prototype.hasOwnProperty.call(observedEls, k) && (!observedEls[k] || !observedEls[k].isConnected)) {
        delete observedEls[k];
      }
    }
  }

  function onVisibilityChange() {
    if (document.visibilityState === 'hidden') {
      if (rafId) { window.cancelAnimationFrame(rafId); rafId = 0; }
      if (observer) { try { observer.disconnect(); } catch (_) {} }
      return;
    }
    pruneObserved();
    if (!observer) {
      startObserver();
    } else if (document.body) {
      try { observer.observe(document.body, { childList: true }); } catch (_) {}
      for (var id in WATCH_IDS) {
        if (!Object.prototype.hasOwnProperty.call(WATCH_IDS, id)) continue;
        var el = document.getElementById(id);
        if (el) {
          observedEls[id] = el;
          try { observer.observe(el, { attributes: true, attributeFilter: ['class'] }); } catch (_) {}
        } else {
          delete observedEls[id];
        }
      }
    }
    scheduleSync(true);
  }

  function onResize() { scheduleSync(true); }
  function onReady() { startObserver(); scheduleSync(true); }
  function getZScale() {
    var copy = {};
    for (var k in Z_SCALE) if (Object.prototype.hasOwnProperty.call(Z_SCALE, k)) copy[k] = Z_SCALE[k];
    return copy;
  }

  injectStyles();
  document.addEventListener('visibilitychange', onVisibilityChange, { passive: true });
  window.addEventListener('resize', onResize, { passive: true });
  if (window.visualViewport && typeof window.visualViewport.addEventListener === 'function') {
    window.visualViewport.addEventListener('resize', onResize, { passive: true });
  }
  if (document.readyState === 'loading' || !document.body) {
    document.addEventListener('DOMContentLoaded', onReady, { once: true, passive: true });
  } else {
    onReady();
  }

  window.__agLayoutHarmony = {
    installed: true, getZScale: getZScale, syncOffsets: syncOffsets, getActiveOverlays: getActiveOverlays
  };
})();

