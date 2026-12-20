/**
 * patches/swipe_nav.js - UX-08 Swipe Gesture Physics, Title Hint & Haptics:
 *   - Elastic rubber-band drag curve with thumb-tracked vertical anchor
 *   - Edge-anchored SVG Bezier trail (#aero-swipe-trail) with Mali-safe rendering
 *   - Hysteresis threshold haptics (.aero-swipe-haptic) via window.__agHaptics
 *   - Remembered conversation title hint (#aero-swipe-hint) on edge pull
 */
(function () {
  'use strict';
  if (window.__AG_SWIPE_NAV__) return;
  window.__AG_SWIPE_NAV__ = true;

  var STORAGE_KEY = 'aero_swipe_last_conv', TITLE_KEY = 'aero_swipe_last_title', ENABLED_KEY = 'aero_swipe_enabled';
  var STYLE_ID = 'aero-swipe-nav-style', SVG_NS = 'http://www.w3.org/2000/svg';
  var CONV_RE = /^\/c\/([^/?#]+)/;
  var APP_SUFFIX_RE = /\s*[-|\u00b7\u2013\u2014]\s*(?:Jetski(?:\s+Web)?|Antigravity|AgArmor|AGY)\s*$/i;
  var GENERIC_TITLE_RE = /^(?:Jetski(?:\s+Web)?|Antigravity|AgArmor|AGY)$/i;
  var LOCK_DIST = 14, TRIGGER_DIST = 68, HAPTIC_HYST = 10, FLICK_DIST = 42, FLICK_VEL = 0.55, RATIO = 1.55, WIDE_BP = 900;
  var TRAIL_W = 76, TRAIL_H = 220;
  var BLOCKED_SEL = 'input, textarea, select, [contenteditable]:not([contenteditable="false"]), [role="textbox"], [role="slider"], #aero-steps-card, #aero-pill, #aero-conn-pill, #aero-sheet-overlay, #aero-media-lightbox, #aero-quick-chips, #aero-scroll-fab, #aero-toast, #aero-composer-meta, #aero-chat-search, [data-aero-msg-actions], [data-aero-code-bar], .aero-code-pre, [data-no-swipe], .monaco-editor, .xterm, .aero-md-table-wrap';
  var lastConv = '', lastTitle = '', track = null, hapticArmed = false, nodes = null, convTimer = null;

  function sanitizeTitle(raw) {
    if (!raw) return '';
    var s = String(raw).replace(/[\r\n\t\x00-\x1f\x7f]+/g, ' ').replace(/\s+/g, ' ').replace(/^\s+|\s+$/g, '');
    if (!s) return '';
    return s.length > 28 ? (s.slice(0, 27).replace(/\s+$/, '') + '\u2026') : s;
  }

  try {
    var stored = sessionStorage.getItem(STORAGE_KEY) || '';
    if (CONV_RE.test(stored)) lastConv = stored;
    lastTitle = sanitizeTitle(sessionStorage.getItem(TITLE_KEY) || '');
  } catch (_) {}

  function readSwipeEnabled() {
    try {
      var raw = window.localStorage && window.localStorage.getItem(ENABLED_KEY);
      if (raw === '0' || raw === 'false') return false;
      if (raw === '1' || raw === 'true') return true;
    } catch (_) {}
    return true;
  }

  var swipeEnabled = readSwipeEnabled();
  function isEnabled() { return swipeEnabled; }
  function setEnabled(flag) {
    swipeEnabled = !!flag;
    try { if (window.localStorage) window.localStorage.setItem(ENABLED_KEY, swipeEnabled ? 'true' : 'false'); } catch (_) {}
    if (!swipeEnabled) cancelGesture();
    return swipeEnabled;
  }
  function triggerHaptic(style) {
    try { if (window.__agHaptics && typeof window.__agHaptics.trigger === 'function') window.__agHaptics.trigger(style); } catch (_) {}
  }

  function captureTitleForPath(path) {
    var basePath = (path || '').split('?')[0];
    try {
      var links = document.querySelectorAll('a[href]');
      for (var i = 0; i < links.length; i++) {
        var href = links[i].getAttribute('href') || '';
        if (href === path || href === basePath) {
          var txt = sanitizeTitle(links[i].textContent || '');
          if (txt) return txt;
        }
      }
    } catch (_) {}
    try {
      var dt = String(document.title || '').replace(APP_SUFFIX_RE, '').replace(/^\s+|\s+$/g, '');
      if (dt && !GENERIC_TITLE_RE.test(dt)) { var clean = sanitizeTitle(dt); if (clean) return clean; }
    } catch (_) {}
    var m = CONV_RE.exec(basePath);
    return m ? sanitizeTitle('Chat ' + m[1].slice(0, 8)) : '';
  }

  function recordCurrentIfConv() {
    var p = (window.location.pathname || '') + (window.location.search || '');
    if (!CONV_RE.test(p)) return;
    lastConv = p;
    var t = captureTitleForPath(p);
    if (t) lastTitle = t;
    try {
      sessionStorage.setItem(STORAGE_KEY, p);
      if (lastTitle) sessionStorage.setItem(TITLE_KEY, lastTitle);
    } catch (_) {}
  }

  function scheduleConvSync() {
    if (convTimer) { clearTimeout(convTimer); convTimer = null; }
    if (document.visibilityState !== 'hidden') convTimer = setTimeout(function () { convTimer = null; recordCurrentIfConv(); scheduleConvSync(); }, 1500);
  }
  recordCurrentIfConv(); scheduleConvSync();
  window.addEventListener('popstate', recordCurrentIfConv, { passive: true, capture: true });
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'hidden') { if (convTimer) { clearTimeout(convTimer); convTimer = null; } } else { recordCurrentIfConv(); scheduleConvSync(); }
  }, { passive: true });

  function injectStyles() {
    if (document.getElementById(STYLE_ID)) return;
    var st = document.createElement('style');
    st.id = STYLE_ID;
    st.textContent =
      '#aero-swipe-trail{position:fixed;top:0;width:' + TRAIL_W + 'px;height:' + TRAIL_H + 'px;z-index:2147482984;pointer-events:none;overflow:visible;opacity:0;transition:opacity .12s ease;}' +
      'html:not(.light) #aero-swipe-trail path,html.dark #aero-swipe-trail path{fill:rgba(125,166,255,.20);stroke:rgba(147,183,255,.52);stroke-width:1.5;transition:fill .12s ease,stroke .12s ease;}' +
      'html:not(.light) #aero-swipe-trail.ag-ready path,html.dark #aero-swipe-trail.ag-ready path{fill:var(--aero-accent-soft,rgba(174,154,255,.30));stroke:var(--aero-accent-2,#ae9aff);}' +
      'html.light #aero-swipe-trail path{fill:rgba(2,132,199,.14);stroke:rgba(2,132,199,.45);stroke-width:1.5;transition:fill .12s ease,stroke .12s ease;}' +
      'html.light #aero-swipe-trail.ag-ready path{fill:var(--aero-accent-soft,rgba(2,132,199,.24));stroke:var(--aero-accent,#0284c7);}' +
      '#aero-swipe-pill{position:fixed;top:50%;z-index:2147482985;pointer-events:none;width:38px;height:56px;border-radius:18px;display:flex;align-items:center;justify-content:center;font-size:20px;font-weight:700;opacity:0;transform:translate3d(0,-50%,0) scale(.84);backdrop-filter:blur(14px) saturate(145%);-webkit-backdrop-filter:blur(14px) saturate(145%);transition:opacity .12s ease,border-color .12s ease,background .12s ease,box-shadow .12s ease;}' +
      'html:not(.light) #aero-swipe-pill,html.dark #aero-swipe-pill{background:rgba(15,23,44,.86);border:1px solid rgba(147,183,255,.32);color:#cfe0ff;box-shadow:0 8px 24px rgba(4,8,20,.52),inset 0 1px 0 rgba(255,255,255,.14);}' +
      'html:not(.light) #aero-swipe-pill.ag-ready,html.dark #aero-swipe-pill.ag-ready,html:not(.light) #aero-swipe-pill.aero-swipe-haptic,html.dark #aero-swipe-pill.aero-swipe-haptic{background:rgba(26,40,76,.94);border-color:var(--aero-accent-border,rgba(147,183,255,.85));color:#ffffff;box-shadow:0 0 18px var(--aero-accent-glow,rgba(125,166,255,.55));}' +
      'html.light #aero-swipe-pill{background:rgba(255,255,255,.90);border:1px solid rgba(15,23,42,.18);color:#0f172a;box-shadow:0 8px 22px rgba(15,23,42,.16);}' +
      'html.light #aero-swipe-pill.ag-ready,html.light #aero-swipe-pill.aero-swipe-haptic{background:var(--aero-accent,#0284c7);border-color:var(--aero-accent,#0284c7);color:#ffffff;box-shadow:0 0 16px var(--aero-accent-glow,rgba(2,132,199,.38));}' +
      '#aero-swipe-hint{position:fixed;top:50%;z-index:2147482986;pointer-events:none;box-sizing:border-box;font-family:\'Aero Comfortaa\',\'Comfortaa\',system-ui,-apple-system,sans-serif;font-size:11px;font-weight:600;line-height:1.2;max-width:168px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;padding:6px 10px;border-radius:12px;opacity:0;transform:translate3d(0,-50%,0);transition:opacity .12s ease,border-color .12s ease;}' +
      'html:not(.light) #aero-swipe-hint,html.dark #aero-swipe-hint{background:rgba(15,23,44,.90);border:1px solid var(--aero-accent-soft,rgba(147,183,255,.28));color:#dce8ff;box-shadow:0 6px 18px rgba(4,8,20,.48);}' +
      'html.light #aero-swipe-hint{background:rgba(255,255,255,.94);border:1px solid var(--aero-accent-soft,rgba(15,23,42,.14));color:#0f172a;box-shadow:0 6px 16px rgba(15,23,42,.14);}' +
      '@media (prefers-reduced-motion:reduce){#aero-swipe-pill,#aero-swipe-trail,#aero-swipe-trail path,#aero-swipe-hint{transition:none!important;}}';
    (document.head || document.documentElement).appendChild(st);
  }

  function ensureDiv(id) {
    var el = document.getElementById(id);
    if (!el) { el = document.createElement('div'); el.id = id; el.setAttribute('aria-hidden', 'true'); document.body.appendChild(el); }
    return el;
  }

  function ensureNodes() {
    if (nodes && nodes.pill.parentNode && nodes.trail.parentNode && nodes.hint.parentNode) return nodes;
    if (!document.body) return null;
    injectStyles();
    var trail = document.getElementById('aero-swipe-trail'), pathEl = trail ? trail.querySelector('path') : null;
    if (!trail) {
      trail = document.createElementNS(SVG_NS, 'svg');
      trail.setAttribute('id', 'aero-swipe-trail'); trail.setAttribute('aria-hidden', 'true');
      trail.setAttribute('viewBox', '0 0 ' + TRAIL_W + ' ' + TRAIL_H);
      pathEl = document.createElementNS(SVG_NS, 'path');
      trail.appendChild(pathEl); document.body.appendChild(trail);
    }
    nodes = { trail: trail, path: pathEl, pill: ensureDiv('aero-swipe-pill'), hint: ensureDiv('aero-swipe-hint') };
    return nodes;
  }

  function hidePill() {
    hapticArmed = false;
    var p = nodes ? nodes.pill : document.getElementById('aero-swipe-pill');
    var tr = nodes ? nodes.trail : document.getElementById('aero-swipe-trail');
    var hi = nodes ? nodes.hint : document.getElementById('aero-swipe-hint');
    if (p) { p.style.opacity = '0'; p.classList.remove('ag-ready'); p.classList.remove('aero-swipe-haptic'); }
    if (tr) { tr.style.opacity = '0'; tr.classList.remove('ag-ready'); }
    if (hi) hi.style.opacity = '0';
  }

  function dampProgress(signed) {
    if (signed <= 0) return 0;
    var r = signed / TRIGGER_DIST;
    return r <= 1 ? r : (1 + 0.35 * ((r - 1) / ((r - 1) + 1.15)));
  }

  function resolveHintText(dir, isWide) {
    var path = window.location.pathname || '/';
    if (dir === 'left') {
      if ((path === '/' || !CONV_RE.test(path)) && CONV_RE.test(lastConv)) return lastTitle || 'Return to chat';
      return isWide ? 'Sidebar' : '';
    }
    if (CONV_RE.test(path)) return isWide ? 'Sidebar' : 'Chats';
    return (path !== '/' && path.length > 1) ? 'Chats' : (isWide ? 'Sidebar' : '');
  }

  function showPill(dir, damped, ready, cy, hintText) {
    var n = ensureNodes();
    if (!n) return;
    var p = Math.max(0, Math.min(1.35, damped)), norm = Math.min(1, p);
    var offset = Math.round(6 + p * 14), hintOffset = offset + 46, yPx = Math.round(cy), ctrl = Math.round(p * 86);
    var dAttr = dir === 'right' ? ('M 0 12 Q ' + ctrl + ' 110 0 208 Z') : ('M ' + TRAIL_W + ' 12 Q ' + (TRAIL_W - ctrl) + ' 110 ' + TRAIL_W + ' 208 Z');

    n.trail.style.top = Math.round(yPx - TRAIL_H / 2) + 'px';
    n.trail.style.opacity = String((0.18 + norm * 0.82).toFixed(2));
    n.trail.classList.toggle('ag-ready', !!ready);
    if (n.path) n.path.setAttribute('d', dAttr);

    n.pill.style.top = yPx + 'px';
    n.pill.style.opacity = String((0.25 + norm * 0.75).toFixed(2));
    n.pill.style.transform = 'translate3d(0,-50%,0) scale(' + (0.84 + p * 0.16).toFixed(3) + ')';
    n.pill.classList.toggle('ag-ready', !!ready);
    n.pill.classList.toggle('aero-swipe-haptic', !!ready);

    if (dir === 'right') {
      n.trail.style.left = '0px'; n.trail.style.right = 'auto';
      n.pill.style.left = offset + 'px'; n.pill.style.right = 'auto';
      n.pill.textContent = '\u2039';
      n.hint.style.left = hintOffset + 'px'; n.hint.style.right = 'auto';
    } else {
      n.trail.style.right = '0px'; n.trail.style.left = 'auto';
      n.pill.style.right = offset + 'px'; n.pill.style.left = 'auto';
      n.pill.textContent = '\u203a';
      n.hint.style.right = hintOffset + 'px'; n.hint.style.left = 'auto';
    }

    if (hintText) {
      n.hint.textContent = hintText; n.hint.style.top = yPx + 'px';
      n.hint.style.opacity = String(Math.max(0, Math.min(1, (norm - 0.12) * 1.15)).toFixed(2));
    } else n.hint.style.opacity = '0';
  }

  function isOverlayActive() {
    try {
      if (window.__agMediaLightbox && window.__agMediaLightbox.isOpen && window.__agMediaLightbox.isOpen()) return true;
      if (window.__agControlSheet && window.__agControlSheet.isOpen && window.__agControlSheet.isOpen()) return true;
      var sc = document.getElementById('aero-steps-card');
      if (sc && sc.classList.contains('ag-dragging')) return true;
    } catch (_) {}
    return false;
  }

  function isBlockedTarget(target) {
    if (isOverlayActive() || !target || !(target instanceof Element) || target.closest(BLOCKED_SEL)) return true;
    try { var sel = window.getSelection && window.getSelection(); if (sel && sel.toString && sel.toString().length > 0) return true; } catch (_) {}
    return false;
  }

  function hasHorizontalScrollInDirection(target, dir) {
    for (var el = target; el && el !== document.body && el !== document.documentElement; el = el.parentElement) {
      if (!(el instanceof HTMLElement)) continue;
      var maxScroll = el.scrollWidth - el.clientWidth;
      if (maxScroll <= 3) continue;
      if (el.tagName === 'PRE' || el.tagName === 'TABLE') return true;
      var ox = window.getComputedStyle(el).overflowX;
      if ((ox === 'auto' || ox === 'scroll') && ((dir === 'right' && el.scrollLeft > 1) || (dir === 'left' && el.scrollLeft < maxScroll - 1))) return true;
    }
    return false;
  }

  function navigateToPath(targetPath) {
    try {
      if (!targetPath) return false;
      var current = (window.location.pathname || '') + (window.location.search || '');
      if (current === targetPath) return false;
      var basePath = targetPath.split('?')[0], links = document.querySelectorAll('a[href]');
      for (var i = 0; i < links.length; i++) {
        var href = links[i].getAttribute('href') || '';
        if (href === targetPath || href === basePath) { links[i].click(); return true; }
      }
      window.history.pushState(null, '', targetPath);
      return true;
    } catch (_) { return false; }
  }

  function toggleWideSidebar() {
    try {
      var ev = new KeyboardEvent('keydown', { key: 'b', code: 'KeyB', ctrlKey: true, bubbles: true, cancelable: true });
      document.dispatchEvent(ev); window.dispatchEvent(ev);
    } catch (_) {}
  }

  function canSwipe(dir, isWide) {
    var path = window.location.pathname || '/';
    if (dir === 'right') return (CONV_RE.test(path) || (path !== '/' && path.length > 1)) ? true : isWide;
    if (dir === 'left') return ((path === '/' || !CONV_RE.test(path)) && CONV_RE.test(lastConv)) ? true : isWide;
    return false;
  }

  function performSwipe(dir, isWide) {
    var path = window.location.pathname || '/';
    if (dir === 'right') {
      if (CONV_RE.test(path)) { recordCurrentIfConv(); if (isWide) toggleWideSidebar(); else navigateToPath('/'); return true; }
      if (path !== '/' && path.length > 1) { navigateToPath('/'); return true; }
      if (isWide) { toggleWideSidebar(); return true; }
      return false;
    }
    if (dir === 'left') {
      if ((path === '/' || !CONV_RE.test(path)) && CONV_RE.test(lastConv)) { navigateToPath(lastConv); return true; }
      if (isWide) { toggleWideSidebar(); return true; }
    }
    return false;
  }

  function clampY(y, vh) { var lo = vh * 0.18, hi = vh * 0.82; return y < lo ? lo : (y > hi ? hi : y); }

  function findTouch(list, id) {
    if (!list) return null;
    for (var i = 0; i < list.length; i++) if (list[i].identifier === id) return list[i];
    return null;
  }

  document.addEventListener('touchstart', function (e) {
    if (!swipeEnabled) { track = null; return; }
    if (!e.touches || e.touches.length !== 1) { track = null; hidePill(); return; }
    var t = e.touches[0];
    if (isBlockedTarget(e.target)) { track = null; return; }
    var vw = window.innerWidth || 360, vh = window.innerHeight || 640;
    if (t.clientX < 18 || t.clientX > vw - 18) { track = null; return; }
    hapticArmed = false;
    track = {
      id: t.identifier, sx: t.clientX, sy: t.clientY, lx: t.clientX,
      cy: clampY(t.clientY, vh), vw: vw, vh: vh, isWide: vw >= WIDE_BP,
      st: performance.now(), target: e.target, dir: null, hint: '', locked: false, aborted: false
    };
  }, { passive: true, capture: true });

  document.addEventListener('touchmove', function (e) {
    if (!swipeEnabled || !track || track.aborted) return;
    if (!e.touches || e.touches.length !== 1) { track.aborted = true; hidePill(); return; }
    var t = findTouch(e.touches, track.id);
    if (!t) return;
    var dx = t.clientX - track.sx, dy = t.clientY - track.sy;
    track.cy = clampY(t.clientY, track.vh);

    if (!track.locked) {
      if (Math.sqrt(dx * dx + dy * dy) < LOCK_DIST) return;
      if (Math.abs(dx) <= Math.abs(dy) * RATIO) { track.aborted = true; hidePill(); return; }
      var dir = dx > 0 ? 'right' : 'left';
      if (!canSwipe(dir, track.isWide) || hasHorizontalScrollInDirection(track.target, dir)) { track.aborted = true; hidePill(); return; }
      track.dir = dir;
      track.hint = resolveHintText(dir, track.isWide);
      track.locked = true;
    }

    track.lx = t.clientX;
    var signed = track.dir === 'right' ? dx : -dx;
    if (signed <= 0) { hidePill(); return; }
    if (!hapticArmed && signed >= TRIGGER_DIST) { hapticArmed = true; triggerHaptic('tick'); }
    else if (hapticArmed && signed < TRIGGER_DIST - HAPTIC_HYST) { hapticArmed = false; }
    showPill(track.dir, dampProgress(signed), hapticArmed, track.cy, track.hint);
  }, { passive: true, capture: true });

  function finishTouch(e) {
    if (!track) return;
    var cur = track;
    track = null;
    hidePill();
    if (cur.aborted || !cur.locked || !cur.dir) return;
    var t = findTouch(e && e.changedTouches, cur.id);
    var endX = t ? t.clientX : cur.lx;
    var signed = cur.dir === 'right' ? (endX - cur.sx) : (cur.sx - endX);
    var vel = signed / Math.max(16, performance.now() - cur.st);
    if (signed >= TRIGGER_DIST || (signed >= FLICK_DIST && vel >= FLICK_VEL)) {
      if (performSwipe(cur.dir, cur.isWide)) triggerHaptic('light');
    }
  }

  function cancelGesture() { if (!track) return false; track = null; hapticArmed = false; hidePill(); return true; }
  document.addEventListener('touchend', finishTouch, { passive: true, capture: true });
  document.addEventListener('touchcancel', cancelGesture, { passive: true, capture: true });

  window.__agSwipeNav = {
    installed: true, getLastConversation: function () { return lastConv; },
    getLastTitle: function () { return lastTitle; }, isEnabled: isEnabled, setEnabled: setEnabled,
    cancelGesture: cancelGesture, syncHistory: recordCurrentIfConv
  };
})();

