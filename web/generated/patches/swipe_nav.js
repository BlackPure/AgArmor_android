/**
 * patches/swipe_nav.js - Native-feeling horizontal swipe navigation for Antigravity Android WebView:
 *   - Swipe left -> right inside a conversation (/c/<id>): remembers that exact conversation
 *     and returns to the conversation list (/) (or toggles sidebar on wide screens).
 *   - Swipe right -> left on the conversation list (/): returns directly to the remembered
 *     conversation (/c/<id>).
 *   - Respects horizontal scroll containers (<pre>, code blocks, tables), inputs, sliders,
 *     text selections, and Aero draggable cards; renders a frosted directional edge pill.
 */
(function () {
  'use strict';
  if (window.__AG_SWIPE_NAV__) return;
  window.__AG_SWIPE_NAV__ = true;

  var STORAGE_KEY = 'aero_swipe_last_conv';
  var ENABLED_KEY = 'aero_swipe_enabled';
  var CONV_RE = /^\/c\/[^/?#]+/;
  var LOCK_DIST = 14;
  var TRIGGER_DIST = 68;
  var FLICK_DIST = 42;
  var FLICK_VEL = 0.55; // px/ms
  var RATIO = 1.55;
  var WIDE_BP = 900;

  var lastConv = '';
  try {
    var stored = sessionStorage.getItem(STORAGE_KEY) || '';
    if (CONV_RE.test(stored)) lastConv = stored;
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

  function isEnabled() {
    return swipeEnabled;
  }

  function setEnabled(flag) {
    swipeEnabled = !!flag;
    try {
      if (window.localStorage) window.localStorage.setItem(ENABLED_KEY, swipeEnabled ? 'true' : 'false');
    } catch (_) {}
    if (!swipeEnabled) {
      track = null;
      hidePill();
    }
    return swipeEnabled;
  }

  function recordCurrentIfConv() {
    var p = (window.location.pathname || '') + (window.location.search || '');
    if (CONV_RE.test(p)) {
      lastConv = p;
      try { sessionStorage.setItem(STORAGE_KEY, p); } catch (_) {}
    }
  }

  // Keep lastConv fresh across normal clicks & router transitions
  recordCurrentIfConv();
  window.addEventListener('popstate', recordCurrentIfConv, { passive: true });
  setInterval(recordCurrentIfConv, 1500);

  function injectStyles() {
    if (document.getElementById('aero-swipe-nav-style')) return;
    var st = document.createElement('style');
    st.id = 'aero-swipe-nav-style';
    st.textContent =
      '#aero-swipe-pill{position:fixed;top:50%;z-index:2147482985;pointer-events:none;' +
      'width:38px;height:56px;border-radius:18px;display:flex;align-items:center;justify-content:center;' +
      'background:rgba(15,23,44,.86);backdrop-filter:blur(14px) saturate(145%);' +
      '-webkit-backdrop-filter:blur(14px) saturate(145%);' +
      'border:1px solid rgba(147,183,255,.32);color:#cfe0ff;font-size:20px;font-weight:700;' +
      'box-shadow:0 8px 24px rgba(4,8,20,.52),inset 0 1px 0 rgba(255,255,255,.14);' +
      'opacity:0;transform:translate3d(0,-50%,0) scale(.84);transition:opacity .12s ease,border-color .12s ease,background .12s ease;}' +
      'html.light #aero-swipe-pill{background:rgba(255,255,255,.90);color:#0f172a;border-color:rgba(15,23,42,.18);box-shadow:0 8px 22px rgba(15,23,42,.16);}' +
      '#aero-swipe-pill.ag-ready{border-color:rgba(147,183,255,.85);background:rgba(26,40,76,.94);color:#ffffff;box-shadow:0 0 18px rgba(125,166,255,.55);}' +
      'html.light #aero-swipe-pill.ag-ready{background:rgba(2,132,199,.92);color:#ffffff;border-color:rgba(2,132,199,1);}';
    (document.head || document.documentElement).appendChild(st);
  }

  function getPill() {
    var el = document.getElementById('aero-swipe-pill');
    if (el) return el;
    injectStyles();
    el = document.createElement('div');
    el.id = 'aero-swipe-pill';
    el.setAttribute('aria-hidden', 'true');
    if (document.body) document.body.appendChild(el);
    return el;
  }

  function hidePill() {
    var el = document.getElementById('aero-swipe-pill');
    if (!el) return;
    el.style.opacity = '0';
    el.classList.remove('ag-ready');
  }

  function showPill(dir, progress, ready) {
    var el = getPill();
    if (!el || !el.parentNode) return;
    var p = Math.max(0, Math.min(1, progress));
    if (dir === 'right') {
      el.style.left = Math.round(6 + p * 14) + 'px';
      el.style.right = 'auto';
      el.textContent = '\u2039'; // ‹ back to list
    } else {
      el.style.right = Math.round(6 + p * 14) + 'px';
      el.style.left = 'auto';
      el.textContent = '\u203a'; // › forward to chat
    }
    el.style.opacity = String((0.25 + p * 0.75).toFixed(2));
    el.style.transform = 'translate3d(0,-50%,0) scale(' + (0.84 + p * 0.18).toFixed(3) + ')';
    el.classList.toggle('ag-ready', !!ready);
  }

  function isBlockedTarget(target) {
    if (!target || !(target instanceof Element)) return true;
    if (target.closest('input, textarea, select, [contenteditable]:not([contenteditable="false"]), [role="textbox"], [role="slider"], #aero-steps-card, #aero-pill, #aero-sheet-overlay, [data-no-swipe], .monaco-editor, .xterm')) {
      return true;
    }
    try {
      var sel = window.getSelection && window.getSelection();
      if (sel && sel.toString && sel.toString().length > 0) return true;
    } catch (_) {}
    return false;
  }

  function hasHorizontalScrollInDirection(target, dir) {
    var el = target;
    while (el && el !== document.body && el !== document.documentElement) {
      if (el instanceof HTMLElement) {
        var cs = window.getComputedStyle(el);
        var ox = cs.overflowX;
        if (ox === 'auto' || ox === 'scroll') {
          var maxScroll = el.scrollWidth - el.clientWidth;
          if (maxScroll > 3) {
            if (dir === 'right' && el.scrollLeft > 1) return true;
            if (dir === 'left' && el.scrollLeft < maxScroll - 1) return true;
          }
        }
      }
      el = el.parentElement;
    }
    return false;
  }

  function navigateToPath(targetPath) {
    try {
      if (!targetPath) return false;
      var current = (window.location.pathname || '') + (window.location.search || '');
      if (current === targetPath) return false;
      var basePath = targetPath.split('?')[0];
      var links = document.querySelectorAll('a[href]');
      for (var i = 0; i < links.length; i++) {
        var href = links[i].getAttribute('href') || '';
        if (href === targetPath || href === basePath) {
          links[i].click();
          return true;
        }
      }
      window.history.pushState(null, '', targetPath);
      return true;
    } catch (_) {
      return false;
    }
  }

  function toggleWideSidebar() {
    try {
      var ev = new KeyboardEvent('keydown', {
        key: 'b',
        code: 'KeyB',
        ctrlKey: true,
        bubbles: true,
        cancelable: true
      });
      document.dispatchEvent(ev);
      window.dispatchEvent(ev);
    } catch (_) {}
  }

  function canSwipe(dir) {
    var path = window.location.pathname || '/';
    var isWide = window.innerWidth >= WIDE_BP;
    if (dir === 'right') {
      if (CONV_RE.test(path) || (path !== '/' && path.length > 1)) return true;
      return isWide;
    }
    if (dir === 'left') {
      if ((path === '/' || !CONV_RE.test(path)) && CONV_RE.test(lastConv)) return true;
      return isWide;
    }
    return false;
  }

  function performSwipe(dir) {
    var path = window.location.pathname || '/';
    var isWide = window.innerWidth >= WIDE_BP;

    if (dir === 'right') {
      if (CONV_RE.test(path)) {
        lastConv = path + (window.location.search || '');
        try { sessionStorage.setItem(STORAGE_KEY, lastConv); } catch (_) {}
        if (isWide) {
          toggleWideSidebar();
        } else {
          navigateToPath('/');
        }
        return true;
      }
      if (path !== '/' && path.length > 1) {
        navigateToPath('/');
        return true;
      }
      if (isWide) {
        toggleWideSidebar();
        return true;
      }
      return false;
    }

    if (dir === 'left') {
      if ((path === '/' || !CONV_RE.test(path)) && CONV_RE.test(lastConv)) {
        navigateToPath(lastConv);
        return true;
      }
      if (isWide) {
        toggleWideSidebar();
        return true;
      }
      return false;
    }
    return false;
  }

  var track = null;

  document.addEventListener('touchstart', function (e) {
    if (!swipeEnabled) { track = null; return; }
    if (!e.touches || e.touches.length !== 1) { track = null; hidePill(); return; }
    var t = e.touches[0];
    if (isBlockedTarget(e.target)) { track = null; return; }
    // Avoid colliding with Android's system back-edge gesture in the outermost 18px strip
    if (t.clientX < 18 || t.clientX > window.innerWidth - 18) { track = null; return; }
    track = {
      id: t.identifier,
      sx: t.clientX,
      sy: t.clientY,
      lx: t.clientX,
      st: performance.now(),
      lt: performance.now(),
      target: e.target,
      dir: null,
      locked: false,
      aborted: false
    };
  }, { passive: true, capture: true });

  document.addEventListener('touchmove', function (e) {
    if (!swipeEnabled || !track || track.aborted) return;
    if (!e.touches || e.touches.length !== 1) { track.aborted = true; hidePill(); return; }
    var t = null;
    for (var i = 0; i < e.touches.length; i++) {
      if (e.touches[i].identifier === track.id) { t = e.touches[i]; break; }
    }
    if (!t) return;

    var dx = t.clientX - track.sx;
    var dy = t.clientY - track.sy;

    if (!track.locked) {
      if (Math.hypot(dx, dy) < LOCK_DIST) return;
      if (Math.abs(dx) <= Math.abs(dy) * RATIO) {
        track.aborted = true;
        hidePill();
        return;
      }
      var dir = dx > 0 ? 'right' : 'left';
      if (!canSwipe(dir) || hasHorizontalScrollInDirection(track.target, dir)) {
        track.aborted = true;
        hidePill();
        return;
      }
      track.dir = dir;
      track.locked = true;
    }

    var now = performance.now();
    track.lx = t.clientX;
    track.lt = now;
    var signed = track.dir === 'right' ? dx : -dx;
    if (signed <= 0) {
      hidePill();
      return;
    }
    var progress = signed / TRIGGER_DIST;
    showPill(track.dir, progress, signed >= TRIGGER_DIST);
  }, { passive: true, capture: true });

  function finishTouch(e) {
    if (!track) return;
    var cur = track;
    track = null;
    hidePill();
    if (cur.aborted || !cur.locked || !cur.dir) return;

    var t = null;
    if (e && e.changedTouches) {
      for (var i = 0; i < e.changedTouches.length; i++) {
        if (e.changedTouches[i].identifier === cur.id) { t = e.changedTouches[i]; break; }
      }
    }
    var endX = t ? t.clientX : cur.lx;
    var dx = endX - cur.sx;
    var signed = cur.dir === 'right' ? dx : -dx;
    var dt = Math.max(16, performance.now() - cur.st);
    var vel = signed / dt;

    if (signed >= TRIGGER_DIST || (signed >= FLICK_DIST && vel >= FLICK_VEL)) {
      performSwipe(cur.dir);
    }
  }

  document.addEventListener('touchend', finishTouch, { passive: true, capture: true });
  document.addEventListener('touchcancel', function () { track = null; hidePill(); }, { passive: true, capture: true });

  window.__agSwipeNav = {
    installed: true,
    getLastConversation: function () { return lastConv; },
    isEnabled: isEnabled,
    setEnabled: setEnabled
  };
})();

