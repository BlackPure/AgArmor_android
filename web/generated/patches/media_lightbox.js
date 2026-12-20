/**
 * patches/media_lightbox.js - UX-15 Image & Diagram Lightbox Pinch-Zoom Viewer:
 *   - Pure ES5 fullscreen viewer for chat <img> and <svg> diagrams (Mali GPU safe)
 *   - Pinch-to-zoom, double-tap zoom, pan, swipe-down dismiss, dark & light parity
 */
(function () {
  'use strict';
  if (window.__AG_MEDIA_LIGHTBOX__) return;
  window.__AG_MEDIA_LIGHTBOX__ = true;

  var STYLE_ID = 'aero-media-lightbox-style', OVERLAY_ID = 'aero-media-lightbox';
  var IGNORE_SEL = 'aside,[data-sidebar],button,a[href],[role="button"],[id^="aero-"],[data-aero-code-bar],[data-aero-msg-actions],.monaco-editor,.xterm,[data-no-lightbox]';
  var ICON_HINT_RE = /\b(?:avatar|emoji|icon)\b/i;
  var MIN_SCALE = 1, MAX_SCALE = 4, ZOOM_STEP = 0.5, DBL_SCALE = 2.2, DISMISS_DY = 96, DISMISS_VEL = 0.55;
  var overlay = null, stage = null, mediaWrap = null, zoomBadge = null, resetBtn = null, closeBtn = null;
  var open = false, scale = 1, tx = 0, ty = 0, baseW = 0, baseH = 0;
  var openerEl = null, gesture = null, animTimer = 0, suppressClickUntil = 0;
  var lastTapTime = 0, lastTapX = 0, lastTapY = 0;

  function buildStyles() {
    var uiFont = "'Aero Comfortaa','Comfortaa',system-ui,-apple-system,sans-serif";
    return [
      '#' + OVERLAY_ID + '{position:fixed;inset:0;z-index:var(--aero-z-lightbox,2147483005);display:flex;flex-direction:column;opacity:0;pointer-events:none;box-sizing:border-box;padding-top:var(--aero-safe-top,max(10px,env(safe-area-inset-top)));padding-right:var(--aero-safe-right,max(12px,env(safe-area-inset-right)));padding-bottom:var(--aero-safe-bottom,max(12px,env(safe-area-inset-bottom)));padding-left:var(--aero-safe-left,max(12px,env(safe-area-inset-left)));touch-action:none;user-select:none;-webkit-user-select:none;overscroll-behavior:contain;}',
      '#' + OVERLAY_ID + '.ag-open{opacity:1;pointer-events:auto;backdrop-filter:blur(14px);-webkit-backdrop-filter:blur(14px);}',
      'html:not(.light) #' + OVERLAY_ID + ',html.dark #' + OVERLAY_ID + '{background:rgba(6,10,22,0.90);color:#edf3ff;}',
      'html.light #' + OVERLAY_ID + '{background:rgba(241,245,249,0.92);color:#0f172a;}',
      '.aero-lb-bar{position:relative;z-index:2;display:flex;align-items:center;justify-content:space-between;gap:10px;width:100%;padding:4px 2px 10px;box-sizing:border-box;flex:0 0 auto;}',
      '.aero-lb-actions{display:flex;align-items:center;gap:8px;}',
      '.aero-lb-zoom,.aero-lb-btn{font-family:' + uiFont + ';font-size:12px;font-weight:600;line-height:1;border-radius:999px;box-sizing:border-box;display:inline-flex;align-items:center;justify-content:center;}',
      '.aero-lb-zoom{min-height:32px;padding:0 12px;letter-spacing:0.02em;}',
      '.aero-lb-btn{min-width:40px;min-height:40px;padding:0 12px;cursor:pointer;touch-action:manipulation;-webkit-tap-highlight-color:transparent;}',
      '.aero-lb-close{font-size:22px;font-weight:500;padding:0;}.aero-lb-reset[hidden]{display:none;}',
      'html:not(.light) .aero-lb-zoom,html.dark .aero-lb-zoom,html:not(.light) .aero-lb-btn,html.dark .aero-lb-btn{background:rgba(15,23,44,0.88);border:1px solid rgba(147,183,255,0.24);color:#edf3ff;box-shadow:0 4px 14px rgba(4,8,20,0.42);}',
      'html:not(.light) .aero-lb-btn:active,html.dark .aero-lb-btn:active{background:rgba(125,166,255,0.22);border-color:rgba(125,166,255,0.55);}',
      'html:not(.light) .aero-lb-btn:focus-visible,html.dark .aero-lb-btn:focus-visible{outline:none;box-shadow:0 0 0 2px #7da6ff;}',
      'html.light .aero-lb-zoom,html.light .aero-lb-btn{background:rgba(255,255,255,0.90);border:1px solid rgba(15,23,42,0.14);color:#0f172a;box-shadow:0 4px 12px rgba(15,23,42,0.10);}',
      'html.light .aero-lb-btn:active{background:rgba(2,132,199,0.12);border-color:rgba(2,132,199,0.45);}',
      'html.light .aero-lb-btn:focus-visible{outline:none;box-shadow:0 0 0 2px #0284c7;}',
      '.aero-lb-stage{position:relative;flex:1 1 auto;min-height:0;width:100%;display:flex;align-items:center;justify-content:center;overflow:hidden;}',
      '.aero-lb-media{display:flex;align-items:center;justify-content:center;transform-origin:center center;max-width:100%;max-height:100%;}',
      '.aero-lb-img,.aero-lb-svg{display:block;max-width:94vw;max-height:80vh;width:auto;height:auto;pointer-events:auto;}',
      '.aero-lb-img{border-radius:10px;object-fit:contain;}.aero-lb-svg{border-radius:12px;padding:10px;box-sizing:border-box;}',
      'html:not(.light) .aero-lb-svg,html.dark .aero-lb-svg{background:rgba(255,255,255,0.03);border:1px solid rgba(147,183,255,0.20);}',
      'html.light .aero-lb-svg{background:rgba(255,255,255,0.92);border:1px solid rgba(15,23,42,0.12);box-shadow:0 8px 24px rgba(15,23,42,0.08);}',
      '@media (prefers-reduced-motion:no-preference){#' + OVERLAY_ID + '{transition:opacity 180ms ease;}.aero-lb-media.ag-anim{transition:transform 180ms cubic-bezier(.22,1,.36,1);}.aero-lb-btn{transition:background-color 140ms ease,border-color 140ms ease;}}',
      '@media (prefers-reduced-motion:reduce){#' + OVERLAY_ID + ',.aero-lb-media,.aero-lb-btn{transition:none!important;}}'
    ].join('\n');
  }

  function injectStyles() {
    if (document.getElementById(STYLE_ID)) return;
    var st = document.createElement('style'); st.id = STYLE_ID; st.textContent = buildStyles();
    (document.head || document.documentElement).appendChild(st);
  }
  function fireHaptic(kind) { try { if (window.__agHaptics && typeof window.__agHaptics.trigger === 'function') window.__agHaptics.trigger(kind); } catch (_) {} }
  function clampScale(s) { return s < MIN_SCALE ? MIN_SCALE : (s > MAX_SCALE ? MAX_SCALE : s); }
  function clampPan(s, x, y) {
    if (s <= 1.05) return { x: 0, y: 0 };
    var vw = window.innerWidth || 360, vh = window.innerHeight || 640;
    var mw = baseW > 0 ? baseW : vw * 0.85, mh = baseH > 0 ? baseH : vh * 0.6;
    var maxX = Math.max(vw * 0.2, (mw * s - vw * 0.4) / 2), maxY = Math.max(vh * 0.2, (mh * s - vh * 0.4) / 2);
    return { x: x < -maxX ? -maxX : (x > maxX ? maxX : x), y: y < -maxY ? -maxY : (y > maxY ? maxY : y) };
  }
  function applyTransform(animate) {
    if (!mediaWrap) return;
    if (animate) {
      mediaWrap.classList.add('ag-anim');
      if (animTimer) window.clearTimeout(animTimer);
      animTimer = window.setTimeout(function () { animTimer = 0; if (mediaWrap) mediaWrap.classList.remove('ag-anim'); }, 200);
    }
    mediaWrap.style.transform = open ? ('translate3d(' + tx.toFixed(1) + 'px,' + ty.toFixed(1) + 'px,0) scale(' + scale.toFixed(3) + ')') : '';
    if (zoomBadge) zoomBadge.textContent = Math.round(scale * 100) + '%';
    if (resetBtn) resetBtn.hidden = scale <= 1.05;
  }
  function resetView() { scale = 1; tx = 0; ty = 0; if (overlay) overlay.style.opacity = ''; applyTransform(true); return scale; }
  function clearMedia() { if (!mediaWrap) return; while (mediaWrap.firstChild) mediaWrap.removeChild(mediaWrap.firstChild); baseW = 0; baseH = 0; }

  function ensureOverlay() {
    if (overlay && overlay.parentNode) return overlay;
    if (!document.body) return null;
    injectStyles();
    overlay = document.getElementById(OVERLAY_ID);
    if (overlay) {
      stage = overlay.querySelector('.aero-lb-stage'); mediaWrap = overlay.querySelector('.aero-lb-media');
      zoomBadge = overlay.querySelector('.aero-lb-zoom'); resetBtn = overlay.querySelector('.aero-lb-reset');
      closeBtn = overlay.querySelector('.aero-lb-close');
      return overlay;
    }
    overlay = document.createElement('div'); overlay.id = OVERLAY_ID;
    overlay.setAttribute('role', 'dialog'); overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-label', 'Media preview'); overlay.setAttribute('aria-hidden', 'true');

    var bar = document.createElement('div'); bar.className = 'aero-lb-bar';
    zoomBadge = document.createElement('span'); zoomBadge.className = 'aero-lb-zoom';
    zoomBadge.setAttribute('aria-live', 'polite'); zoomBadge.textContent = '100%';

    var actions = document.createElement('div'); actions.className = 'aero-lb-actions';
    resetBtn = document.createElement('button'); resetBtn.type = 'button'; resetBtn.className = 'aero-lb-btn aero-lb-reset';
    resetBtn.setAttribute('aria-label', 'Reset zoom'); resetBtn.textContent = '1x'; resetBtn.hidden = true;
    resetBtn.addEventListener('click', function (e) { e.stopPropagation(); resetView(); fireHaptic('tick'); });

    closeBtn = document.createElement('button'); closeBtn.type = 'button'; closeBtn.className = 'aero-lb-btn aero-lb-close';
    closeBtn.setAttribute('aria-label', 'Close media preview'); closeBtn.textContent = '\u00d7';
    closeBtn.addEventListener('click', function (e) { e.stopPropagation(); closeLightbox(); });

    actions.appendChild(resetBtn); actions.appendChild(closeBtn);
    bar.appendChild(zoomBadge); bar.appendChild(actions);

    stage = document.createElement('div'); stage.className = 'aero-lb-stage';
    mediaWrap = document.createElement('div'); mediaWrap.className = 'aero-lb-media';
    mediaWrap.addEventListener('dblclick', function (e) {
      if (!open || Date.now() < suppressClickUntil) return;
      e.preventDefault(); e.stopPropagation();
      zoomAtPoint(scale > 1.05 ? 1 : DBL_SCALE, e.clientX, e.clientY); fireHaptic('light');
    });
    stage.appendChild(mediaWrap); overlay.appendChild(bar); overlay.appendChild(stage);
    document.body.appendChild(overlay);

    overlay.addEventListener('click', onOverlayClick);
    overlay.addEventListener('touchstart', onTouchStart, { passive: true });
    overlay.addEventListener('touchmove', onTouchMove, { passive: false });
    overlay.addEventListener('touchend', onTouchEnd, { passive: true });
    overlay.addEventListener('touchcancel', cancelDrag, { passive: true });
    return overlay;
  }

  function sanitizeSvg(srcSvg, rect) {
    var clone = srcSvg.cloneNode(true), i, j, attrs, name, val;
    var bad = clone.querySelectorAll('script,foreignObject,foreignobject');
    for (i = 0; i < bad.length; i++) if (bad[i].parentNode) bad[i].parentNode.removeChild(bad[i]);
    var nodes = [clone], desc = clone.querySelectorAll('*');
    for (i = 0; i < desc.length; i++) nodes.push(desc[i]);
    for (i = 0; i < nodes.length; i++) {
      attrs = nodes[i].attributes;
      if (!attrs) continue;
      for (j = attrs.length - 1; j >= 0; j--) {
        name = attrs[j].name || ''; val = attrs[j].value || '';
        if (/^on/i.test(name) || ((name === 'href' || name === 'xlink:href') && /^\s*javascript:/i.test(val))) nodes[i].removeAttribute(name);
      }
    }
    var w = Math.max(1, Math.round((rect && rect.width) || parseFloat(clone.getAttribute('width')) || 320));
    var h = Math.max(1, Math.round((rect && rect.height) || parseFloat(clone.getAttribute('height')) || 200));
    if (!clone.getAttribute('viewBox')) clone.setAttribute('viewBox', '0 0 ' + w + ' ' + h);
    clone.setAttribute('width', String(w)); clone.setAttribute('height', String(h));
    clone.setAttribute('preserveAspectRatio', 'xMidYMid meet'); clone.setAttribute('class', 'aero-lb-svg');
    clone.removeAttribute('style');
    return clone;
  }

  function buildMediaNode(el) {
    var tag = el && el.tagName ? el.tagName.toLowerCase() : '';
    var rect = el && el.getBoundingClientRect ? el.getBoundingClientRect() : null;
    if (tag === 'img') {
      var src = el.currentSrc || el.getAttribute('src') || el.src || '';
      if (!src || /^\s*javascript:/i.test(src)) return null;
      var img = document.createElement('img'); img.setAttribute('src', src);
      var alt = el.getAttribute('alt'); if (alt) img.setAttribute('alt', alt);
      img.setAttribute('draggable', 'false'); img.className = 'aero-lb-img';
      return img;
    }
    return tag === 'svg' ? sanitizeSvg(el, rect) : null;
  }

  function openMedia(el) {
    if (!el || el.nodeType !== 1) return false;
    var ov = ensureOverlay(); if (!ov) return false;
    var node = buildMediaNode(el); if (!node) return false;
    openerEl = (document.activeElement && document.activeElement !== document.body) ? document.activeElement : el;
    clearMedia(); mediaWrap.appendChild(node);
    open = true; scale = 1; tx = 0; ty = 0; gesture = null;
    ov.style.opacity = ''; ov.classList.add('ag-open'); ov.setAttribute('aria-hidden', 'false');
    applyTransform(false);
    window.requestAnimationFrame(function () {
      if (!open || !mediaWrap) return;
      var r = mediaWrap.getBoundingClientRect(); baseW = r.width || 0; baseH = r.height || 0;
    });
    fireHaptic('light');
    try { if (closeBtn) closeBtn.focus(); } catch (_) {}
    return true;
  }

  function closeLightbox() {
    if (!open) return;
    open = false; gesture = null; scale = 1; tx = 0; ty = 0;
    if (animTimer) { window.clearTimeout(animTimer); animTimer = 0; }
    if (overlay) { overlay.classList.remove('ag-open'); overlay.setAttribute('aria-hidden', 'true'); overlay.style.opacity = ''; }
    if (mediaWrap) { mediaWrap.classList.remove('ag-anim'); mediaWrap.style.transform = ''; }
    clearMedia();
    if (zoomBadge) zoomBadge.textContent = '100%';
    if (resetBtn) resetBtn.hidden = true;
    var restore = openerEl; openerEl = null;
    try { if (restore && typeof restore.focus === 'function') restore.focus(); } catch (_) {}
  }

  function isIgnored(el) {
    if (!el || el.nodeType !== 1) return true;
    try { return !!(el.closest && el.closest(IGNORE_SEL)); } catch (_) { return true; }
  }

  function findEligibleMedia(target) {
    if (!target || target.nodeType !== 1 || isIgnored(target)) return null;
    var el = target, tag = el.tagName ? el.tagName.toLowerCase() : '';
    if (tag !== 'img') {
      el = el.closest ? el.closest('svg') : null;
      while (el && el.parentNode && el.parentNode.nodeType === 1 && el.parentNode.tagName && el.parentNode.tagName.toLowerCase() === 'svg') el = el.parentNode;
      if (!el) return null;
      tag = 'svg';
    }
    if (isIgnored(el)) return null;
    var rect = el.getBoundingClientRect ? el.getBoundingClientRect() : null;
    if (!rect) return null;
    if (tag === 'img') {
      if (el.complete === false || rect.width < 72 || rect.height < 72) return null;
      var hint = (el.getAttribute('alt') || '') + ' ' + (el.getAttribute('class') || '');
      if (rect.width < 120 && rect.height < 120 && ICON_HINT_RE.test(hint)) return null;
      return el;
    }
    return (rect.width >= 120 && rect.height >= 80) ? el : null;
  }

  function onDocumentClick(e) {
    if (open || e.defaultPrevented || (e.button && e.button !== 0)) return;
    var media = findEligibleMedia(e.target); if (!media) return;
    e.preventDefault(); openMedia(media);
  }
  function onOverlayClick(e) { if (open && Date.now() >= suppressClickUntil && (e.target === overlay || e.target === stage)) closeLightbox(); }
  function touchDist(a, b) { var dx = b.clientX - a.clientX, dy = b.clientY - a.clientY; return Math.sqrt(dx * dx + dy * dy) || 1; }
  function zoomAtPoint(targetScale, px, py) {
    var oldScale = scale, next = clampScale(targetScale);
    if (next <= 1.05) { resetView(); return; }
    var vw = window.innerWidth || 360, vh = window.innerHeight || 640;
    var cx = px - vw / 2, cy = py - vh / 2, ratio = next / oldScale;
    var c = clampPan(next, (tx - cx) * ratio + cx, (ty - cy) * ratio + cy);
    scale = next; tx = c.x; ty = c.y; applyTransform(true);
  }
  function initPinch(a, b) {
    return { mode: 'pinch', startDist: touchDist(a, b), startScale: scale, startMidX: (a.clientX + b.clientX) / 2, startMidY: (a.clientY + b.clientY) / 2, startTx: tx, startTy: ty, moved: true };
  }

  function onTouchStart(e) {
    if (!open || !e.touches || !e.touches.length) return;
    if (e.target && e.target.closest && e.target.closest('.aero-lb-bar')) { gesture = null; return; }
    if (mediaWrap) mediaWrap.classList.remove('ag-anim');
    if (e.touches.length === 2) { gesture = initPinch(e.touches[0], e.touches[1]); return; }
    if (e.touches.length === 1) {
      var t = e.touches[0];
      gesture = { mode: scale > 1.05 ? 'pan' : 'swipe', locked: false, moved: false, sx: t.clientX, sy: t.clientY, startTx: tx, startTy: ty, dismissDy: 0, startTime: performance.now() };
    }
  }

  function onTouchMove(e) {
    if (!open || !gesture || !e.touches) return;
    if (e.touches.length === 2) {
      e.preventDefault();
      var a = e.touches[0], b = e.touches[1];
      if (gesture.mode !== 'pinch') { gesture = initPinch(a, b); return; }
      var dist = touchDist(a, b), mx = (a.clientX + b.clientX) / 2, my = (a.clientY + b.clientY) / 2;
      var next = clampScale(gesture.startScale * (dist / gesture.startDist));
      var vw = window.innerWidth || 360, vh = window.innerHeight || 640;
      var cx = gesture.startMidX - vw / 2, cy = gesture.startMidY - vh / 2, ratio = next / gesture.startScale;
      var c = clampPan(next, (gesture.startTx - cx) * ratio + cx + (mx - gesture.startMidX), (gesture.startTy - cy) * ratio + cy + (my - gesture.startMidY));
      scale = next; tx = c.x; ty = c.y; applyTransform(false); return;
    }
    if (e.touches.length !== 1) return;
    var t = e.touches[0], dx = t.clientX - gesture.sx, dy = t.clientY - gesture.sy;
    if (Math.abs(dx) > 6 || Math.abs(dy) > 6) gesture.moved = true;
    if (gesture.mode === 'pan') {
      e.preventDefault();
      var p = clampPan(scale, gesture.startTx + dx, gesture.startTy + dy);
      tx = p.x; ty = p.y; applyTransform(false);
    } else if (gesture.mode === 'swipe') {
      if (!gesture.locked) { if (dy > 8 && Math.abs(dy) > Math.abs(dx) * 1.1) gesture.locked = true; else return; }
      e.preventDefault();
      gesture.dismissDy = Math.max(0, dy);
      var fade = Math.min(1, gesture.dismissDy / 260);
      if (overlay) overlay.style.opacity = String((1 - fade * 0.55).toFixed(3));
      if (mediaWrap) mediaWrap.style.transform = 'translate3d(0,' + gesture.dismissDy.toFixed(1) + 'px,0) scale(' + (1 - fade * 0.08).toFixed(3) + ')';
    }
  }

  function cancelDrag() {
    if (!gesture) return;
    var wasSwipe = gesture.mode === 'swipe' && gesture.locked;
    gesture = null;
    if (wasSwipe && open) { if (overlay) overlay.style.opacity = ''; applyTransform(true); }
  }

  function onTouchEnd(e) {
    if (!open || !gesture) return;
    var cur = gesture;
    if (e.touches && e.touches.length > 0) { gesture = null; return; }
    gesture = null;
    if (cur.moved) suppressClickUntil = Date.now() + 260;
    if (cur.mode === 'swipe' && cur.locked) {
      var vel = cur.dismissDy / Math.max(16, performance.now() - cur.startTime);
      if (cur.dismissDy > DISMISS_DY || vel > DISMISS_VEL) { fireHaptic('light'); closeLightbox(); }
      else { if (overlay) overlay.style.opacity = ''; applyTransform(true); }
      return;
    }
    if (!cur.moved && cur.mode !== 'pinch') {
      var ct = e.changedTouches && e.changedTouches[0]; if (!ct) return;
      var now = Date.now(), near = Math.abs(ct.clientX - lastTapX) < 36 && Math.abs(ct.clientY - lastTapY) < 36;
      if (now - lastTapTime < 300 && near) {
        lastTapTime = 0; suppressClickUntil = now + 320;
        zoomAtPoint(scale > 1.05 ? 1 : DBL_SCALE, ct.clientX, ct.clientY); fireHaptic('light');
      } else { lastTapTime = now; lastTapX = ct.clientX; lastTapY = ct.clientY; }
    }
  }

  function stepZoom(delta) {
    scale = clampScale(scale + delta);
    var p = clampPan(scale, tx, ty); tx = p.x; ty = p.y; applyTransform(true); fireHaptic('tick');
  }

  function onKeyDown(e) {
    if (!open) return;
    if (e.key === 'Escape') { e.preventDefault(); closeLightbox(); }
    else if (e.key === '+' || e.key === '=') { e.preventDefault(); stepZoom(ZOOM_STEP); }
    else if (e.key === '-' || e.key === '_') { e.preventDefault(); stepZoom(-ZOOM_STEP); }
    else if (e.key === '0') { e.preventDefault(); resetView(); fireHaptic('tick'); }
  }

  try {
    document.addEventListener('click', onDocumentClick);
    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('visibilitychange', cancelDrag, { passive: true });
  } catch (_) {}

  window.__agMediaLightbox = {
    installed: true, open: openMedia, close: closeLightbox,
    isOpen: function () { return open; }, getScale: function () { return scale; }, resetView: resetView
  };
})();

