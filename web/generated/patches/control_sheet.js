/**
 * patches/control_sheet.js - AgArmor 4-Theme Control Sheet (ES5):
 *   - Upgrades #aero-pill tap into a bottom sheet with live /__agarmor_status telemetry
 *   - 4 calibrated desktop themes: Light (Ink-on-Paper), Dark (Obsidian Graphite), Neon (Midnight Aurora), Mint (Matte Mint Graphite)
 *   - Persisted UX controls: Theme, Density, Font Scale, Desktop Mode, Swipe Nav, Haptics, Chat Search
 *   - Native Antigravity update_steps runs untouched by default
 */
(function () {
  'use strict';
  if (window.__AG_CONTROL_SHEET__) return;
  window.__AG_CONTROL_SHEET__ = true;

  var STYLE_ID = 'aero-control-sheet-style', OVERLAY_ID = 'aero-sheet-overlay', STATUS_URL = '/__agarmor_status';
  var SKINS = ['light', 'dark', 'neon', 'mint'], SKIN_LABELS = ['Light', 'Dark', 'Neon', 'Mint'];
  var SCALES = [0.9, 1, 1.1, 1.2], SCALE_LABELS = ['90%', '100%', '110%', '120%'];
  var ui = null, sheetOpen = false, statusBusy = false, lastFocused = null, drag = null;

  function lsGet(k) { try { return window.localStorage ? window.localStorage.getItem(k) : null; } catch (_) { return null; } }
  function lsSet(k, v) { try { if (window.localStorage) window.localStorage.setItem(k, String(v)); } catch (_) {} }
  function haptic(s) { try { if (window.__agHaptics && typeof window.__agHaptics.trigger === 'function') window.__agHaptics.trigger(s || 'tick'); } catch (_) {} }
  function clampScale(v) { var n = parseFloat(v); return isFinite(n) ? Math.round(Math.max(0.85, Math.min(1.25, n)) * 100) / 100 : 1; }
  function readDensity() { return lsGet('aero_density') === 'compact' ? 'compact' : 'cozy'; }
  function readFontScale() { var r = lsGet('aero_font_scale'); return r ? clampScale(r) : 1; }
  function hasDesktopBridge() { return !!(window.Android && typeof window.Android.setDesktopMode === 'function' && typeof window.Android.isDesktopMode === 'function'); }
  function readDesktopMode() { if (!hasDesktopBridge()) return false; try { return !!window.Android.isDesktopMode(); } catch (_) { return false; } }
  function readSwipeEnabled() {
    if (window.__agSwipeNav && typeof window.__agSwipeNav.isEnabled === 'function') return !!window.__agSwipeNav.isEnabled();
    var r = lsGet('aero_swipe_enabled'); return !(r === '0' || r === 'false');
  }
  function readHapticsEnabled() {
    if (window.__agHaptics && typeof window.__agHaptics.isEnabled === 'function') return !!window.__agHaptics.isEnabled();
    var r = lsGet('aero_haptics_enabled'); return !(r === '0' || r === 'false');
  }
  function normalizeSkin(raw) {
    if (window.__agSkin && typeof window.__agSkin.normalize === 'function') return window.__agSkin.normalize(raw);
    var s = String(raw || '').toLowerCase();
    if (s === 'light' || s === 'dark' || s === 'neon' || s === 'mint') return s;
    if (s === 'emerald') return 'mint';
    if (s === 'midnight') return 'neon';
    return 'dark';
  }
  function readTheme() {
    if (window.__agSkin && typeof window.__agSkin.get === 'function') return window.__agSkin.get();
    return normalizeSkin(lsGet('aero_theme_skin') || window.__AG_HOST_SKIN__ || lsGet('aero_theme_mode') || 'dark');
  }
  function applyDensity(mode, persist) {
    var m = mode === 'compact' ? 'compact' : 'cozy', r = document.documentElement;
    if (r && r.classList) { r.classList.toggle('aero-density-compact', m === 'compact'); r.classList.toggle('aero-density-cozy', m === 'cozy'); }
    if (persist) lsSet('aero_density', m);
    return m;
  }
  function applyFontScale(v, persist) {
    var s = clampScale(v);
    if (document.documentElement && document.documentElement.style) document.documentElement.style.setProperty('--aero-font-scale', String(s));
    if (persist) lsSet('aero_font_scale', s);
    return s;
  }
  function applyTheme(nextSkin, persist) {
    var skin = normalizeSkin(nextSkin || readTheme());
    var isLight = skin === 'light';
    if (window.__agSkin && typeof window.__agSkin.apply === 'function') {
      window.__agSkin.apply(skin, !!persist, !!persist);
    } else {
      var r = document.documentElement;
      if (r) {
        r.setAttribute('data-ag-skin', skin);
        if (r.classList) { r.classList.toggle('light', isLight); r.classList.toggle('dark', !isLight); }
        r.style.colorScheme = isLight ? 'light' : 'dark';
      }
      if (document.body && document.body.classList) {
        document.body.classList.toggle('theme-light', isLight);
        document.body.classList.toggle('theme-dark', !isLight);
      }
      if (persist) {
        lsSet('aero_theme_skin', skin);
        lsSet('aero_theme_mode', isLight ? 'light' : 'dark');
        try {
          if (window.Android) {
            if (typeof window.Android.setAccent === 'function') window.Android.setAccent(skin);
            else if (typeof window.Android.setThemeByUser === 'function') window.Android.setThemeByUser(skin);
            else if (typeof window.Android.setTheme === 'function') window.Android.setTheme(skin);
          }
        } catch (_) {}
      }
    }
    try { if (window.__agThemeSync && typeof window.__agThemeSync.sync === 'function') window.__agThemeSync.sync(); } catch (_) {}
    try { if (window.__agAccentThemes && typeof window.__agAccentThemes.refreshUi === 'function') window.__agAccentThemes.refreshUi(); } catch (_) {}
    return skin;
  }
  function getPrefs() {
    return { theme: readTheme(), density: readDensity(), fontScale: readFontScale(), desktopMode: readDesktopMode(), desktopSupported: hasDesktopBridge(), swipeEnabled: readSwipeEnabled(), hapticsEnabled: readHapticsEnabled() };
  }

  function injectStyles() {
    if (document.getElementById(STYLE_ID)) return;
    var st = document.createElement('style');
    st.id = STYLE_ID;
    st.textContent =
      '#' + OVERLAY_ID + '{position:fixed;inset:0;z-index:2147483000;display:flex;align-items:flex-end;justify-content:center;opacity:0;pointer-events:none;transition:opacity 180ms ease;font-family:\'Aero Comfortaa\',\'Comfortaa\',system-ui,-apple-system,sans-serif;background:rgba(0,0,0,.52);}#' + OVERLAY_ID + '.ag-open{opacity:1;pointer-events:auto;}' +
      '#aero-sheet{width:100%;max-width:480px;max-height:82vh;max-height:82dvh;overflow-y:auto;overscroll-behavior:contain;border-radius:22px 22px 0 0;padding:8px 16px max(18px,env(safe-area-inset-bottom));box-sizing:border-box;transform:translate3d(0,100%,0);transition:transform 210ms cubic-bezier(.22,1,.36,1);background:var(--card,#1b1f24);border:1px solid var(--card-border,rgba(255,255,255,.12));border-bottom:none;color:var(--foreground,#f2f4f7);box-shadow:0 -12px 36px var(--shadow,rgba(0,0,0,.44));}' +
      '#' + OVERLAY_ID + '.ag-open #aero-sheet{transform:translate3d(0,0,0);}#aero-sheet.ag-dragging{transition:none!important;}' +
      '#aero-sheet-handle{display:flex;align-items:center;justify-content:center;min-height:24px;cursor:grab;touch-action:none;margin:-2px 0 4px;}#aero-sheet-handle span{width:40px;height:4px;border-radius:99px;background:var(--muted-foreground,#808b98);opacity:.45;}' +
      '.ag-sh-head{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:12px;}.ag-sh-tw{display:flex;align-items:center;gap:8px;min-width:0;}.ag-sh-dot{width:8px;height:8px;border-radius:50%;flex:0 0 8px;background:var(--outline-border,#e8e6df);box-shadow:0 0 0 2px var(--onyx-key,rgba(232,230,223,.16));}#aero-sheet-title{margin:0;font-size:15px;font-weight:700;letter-spacing:.2px;color:var(--foreground,#f2f4f7);}.ag-sh-act{display:flex;align-items:center;gap:6px;}' +
      '.ag-sh-btn,.ag-seg-btn,.ag-tog-btn{min-height:40px;border-radius:12px;font-family:inherit;font-size:12px;font-weight:600;cursor:pointer;touch-action:manipulation;border:1px solid var(--card-border,rgba(255,255,255,.12));background:var(--secondary,#22272d);color:var(--secondary-foreground,#edf1f5);padding:0 12px;transition:background 140ms ease,border-color 140ms ease,color 140ms ease;}' +
      '.ag-sh-btn:hover,.ag-seg-btn:hover,.ag-tog-btn:hover{background:var(--outline-hover-bg,#252b33);border-color:var(--outline-hover-border,#f7f7f4);}' +
      '.ag-seg-btn[aria-pressed="true"],.ag-tog-btn[aria-pressed="true"]{background:var(--card,#1b1f24);border-color:var(--outline-border,#e8e6df);color:var(--foreground,#f2f4f7);}' +
      '.ag-sh-btn:disabled,.ag-tog-btn:disabled{opacity:.52;cursor:not-allowed;}.ag-sh-btn:focus-visible,.ag-seg-btn:focus-visible,.ag-tog-btn:focus-visible{outline:2px solid var(--focus,#e8e6df);outline-offset:2px;}' +
      '.ag-sh-sec{margin-bottom:12px;}.ag-sh-lbl{font-size:11px;font-weight:700;letter-spacing:.4px;text-transform:uppercase;margin:0 0 6px;color:var(--muted-foreground,#808b98);}' +
      '.ag-stat-k,.ag-row-sub{color:var(--muted-foreground,#808b98);}' +
      '.ag-stat-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;}.ag-stat-card,.ag-rpc-box,.ag-ctrl-card{border-radius:14px;padding:9px 11px;background:var(--muted,rgba(255,255,255,.04));border:1px solid var(--border,rgba(255,255,255,.09));}' +
      '.ag-stat-wide{grid-column:1 / -1;}.ag-stat-k{font-size:10.5px;font-weight:600;margin-bottom:2px;}.ag-stat-v{font-size:12.5px;font-weight:700;word-break:break-word;color:var(--foreground,#f2f4f7);}.ag-mono{font-family:var(--font-mono,\'JetBrains Mono\',ui-monospace,SFMono-Regular,Menlo,monospace);}.ag-rpc-box{margin-top:8px;max-height:92px;overflow-y:auto;font-size:11px;line-height:1.45;background:var(--code-bg,#0d0f12);color:var(--text-2,#b3bcc7);}.ag-rpc-line{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}.ag-status-msg{font-size:12px;margin-top:6px;color:var(--err,#f87171);}' +
      '.ag-ctrl-list{display:flex;flex-direction:column;gap:8px;}.ag-ctrl-card{display:flex;align-items:center;justify-content:space-between;gap:10px;}.ag-ctrl-col{flex-direction:column;align-items:stretch;gap:7px;}.ag-row-lbl{font-size:12.5px;font-weight:700;color:var(--foreground,#f2f4f7);}.ag-row-sub{font-size:11px;}.ag-seg{display:flex;gap:6px;flex:0 0 auto;}.ag-seg-4{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:6px;width:100%;}.ag-seg-btn{padding:0 10px;}.ag-tog-btn{min-width:86px;}' +
      '@media (prefers-reduced-motion:reduce){#' + OVERLAY_ID + ',#aero-sheet,.ag-sh-btn,.ag-seg-btn,.ag-tog-btn{transition:none!important;}}';
    (document.head || document.documentElement).appendChild(st);
  }

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined && text !== null) n.textContent = String(text);
    return n;
  }
  function mkBtn(cls, text, fn) { var b = el('button', cls, text); b.type = 'button'; if (fn) b.addEventListener('click', fn); return b; }
  function mkStat(label, mono, wide) {
    var card = el('div', 'ag-stat-card' + (wide ? ' ag-stat-wide' : ''));
    var v = el('div', 'ag-stat-v' + (mono ? ' ag-mono' : ''), '--');
    card.appendChild(el('div', 'ag-stat-k', label)); card.appendChild(v);
    return { card: card, value: v };
  }
  function setPressed(b, on) { if (b) b.setAttribute('aria-pressed', on ? 'true' : 'false'); }
  function cleanRpc(x) { return String(x == null ? '' : x).replace(/[\r\n\t\x00-\x1f\x7f]+/g, ' ').replace(/^\s+|\s+$/g, ''); }

  function renderStatus(d, err) {
    if (!ui) return;
    if (err || !d) {
      ui.statusMsg.textContent = err || 'Status unavailable'; ui.statusMsg.style.display = 'block';
      ui.statCore.value.textContent = ui.statApex.value.textContent = ui.statShaped.value.textContent = ui.statSteps.value.textContent = '--';
      ui.statUp.card.style.display = 'none'; ui.rpcBox.style.display = 'none'; ui.rpcBox.textContent = '';
      return;
    }
    ui.statusMsg.style.display = 'none';
    ui.statCore.value.textContent = 'v' + String(d.coreVersion || '2.42.0') + ' · :' + String(d.port || 50100);
    ui.statApex.value.textContent = String(d.plugins || 0) + ' plugins · ' + String(d.frame || 'auto');
    ui.statShaped.value.textContent = String(d.shaped || 0) + ' / ' + String(d.reframed || 0);
    var retries = Number(d.probeRetries || 0);
    var secrets = Number(d.secretsMoved || 0);
    var extra = (retries > 0 || secrets > 0) ? (' · R:' + retries + ' S:' + secrets) : '';
    ui.statSteps.value.textContent = 'Native · ' + String(d.hooksHandled || 0) + extra;
    ui.statUp.card.style.display = d.upstreamIp ? '' : 'none';
    if (d.upstreamIp) ui.statUp.value.textContent = String(d.upstreamIp);
    ui.rpcBox.textContent = '';
    var list = Array.isArray(d.recentRpc) ? d.recentRpc.slice(0, 5) : [];
    for (var i = 0; i < list.length; i++) ui.rpcBox.appendChild(el('div', 'ag-rpc-line', cleanRpc(list[i])));
    ui.rpcBox.style.display = list.length ? 'block' : 'none';
  }

  function refreshStatus() {
    if (!ui) buildSheet();
    if (!ui || statusBusy) return;
    statusBusy = true; ui.refreshBtn.disabled = true; ui.refreshBtn.textContent = 'Loading…';
    if (typeof window.fetch !== 'function') {
      statusBusy = false; ui.refreshBtn.disabled = false; ui.refreshBtn.textContent = 'Refresh';
      renderStatus(null, 'Status unavailable'); return;
    }
    window.fetch(STATUS_URL, { cache: 'no-store' })
      .then(function (r) { if (!r || !r.ok) throw new Error('HTTP'); return r.json(); })
      .then(function (j) { renderStatus(j, null); })
      .catch(function () { renderStatus(null, 'Status unavailable'); })
      .then(function () { statusBusy = false; if (ui) { ui.refreshBtn.disabled = false; ui.refreshBtn.textContent = 'Refresh'; } });
  }

  function syncControls() {
    if (!ui) return;
    var p = getPrefs();
    for (var t = 0; t < ui.skinBtns.length; t++) setPressed(ui.skinBtns[t], SKINS[t] === p.theme);
    setPressed(ui.densCozy, p.density === 'cozy'); setPressed(ui.densCompact, p.density === 'compact');
    for (var i = 0; i < ui.scaleBtns.length; i++) setPressed(ui.scaleBtns[i], Math.abs(SCALES[i] - p.fontScale) < 0.03);
    ui.desktopBtn.disabled = !p.desktopSupported;
    if (p.desktopSupported) ui.desktopBtn.removeAttribute('aria-disabled'); else ui.desktopBtn.setAttribute('aria-disabled', 'true');
    ui.desktopBtn.textContent = p.desktopSupported ? (p.desktopMode ? 'On' : 'Off') : 'Bridge N/A';
    setPressed(ui.desktopBtn, p.desktopSupported && p.desktopMode);
    ui.swipeBtn.textContent = p.swipeEnabled ? 'On' : 'Off'; setPressed(ui.swipeBtn, p.swipeEnabled);
    ui.hapticsBtn.textContent = p.hapticsEnabled ? 'On' : 'Off'; setPressed(ui.hapticsBtn, p.hapticsEnabled);
  }

  function syncPillAria() {
    var pill = document.getElementById('aero-pill');
    if (pill) pill.setAttribute('aria-expanded', sheetOpen ? 'true' : 'false');
  }

  function bindHandleDrag(handle, sheet) {
    handle.addEventListener('pointerdown', function (e) {
      if (!sheetOpen) return;
      drag = { id: e.pointerId, sy: e.clientY, dy: 0, el: handle }; sheet.classList.add('ag-dragging');
      try { handle.setPointerCapture(e.pointerId); } catch (_) {}
    }, { passive: true });
    handle.addEventListener('pointermove', function (e) {
      if (!drag || e.pointerId !== drag.id) return;
      drag.dy = Math.max(0, e.clientY - drag.sy);
      sheet.style.transform = 'translate3d(0,' + Math.round(drag.dy) + 'px,0)';
    }, { passive: true });
    function endDrag(e) {
      if (!drag || (e && e.pointerId !== undefined && e.pointerId !== drag.id)) return;
      var dy = drag.dy, pid = drag.id; drag = null;
      sheet.classList.remove('ag-dragging'); sheet.style.transform = '';
      try { if (handle.hasPointerCapture(pid)) handle.releasePointerCapture(pid); } catch (_) {}
      if (dy > 72) closeSheet();
    }
    handle.addEventListener('pointerup', endDrag, { passive: true });
    handle.addEventListener('pointercancel', endDrag, { passive: true });
  }

  function buildSheet() {
    if (ui) return ui;
    var stale = document.getElementById(OVERLAY_ID);
    if (stale && stale.parentNode) stale.parentNode.removeChild(stale);
    if (!document.body) return null;
    injectStyles();

    var overlay = el('div'); overlay.id = OVERLAY_ID; overlay.setAttribute('aria-hidden', 'true');
    var sheet = el('div'); sheet.id = 'aero-sheet';
    sheet.setAttribute('role', 'dialog'); sheet.setAttribute('aria-modal', 'true'); sheet.setAttribute('aria-labelledby', 'aero-sheet-title');
    var handle = el('div'); handle.id = 'aero-sheet-handle'; handle.setAttribute('aria-hidden', 'true');
    handle.appendChild(el('span')); sheet.appendChild(handle);

    var head = el('div', 'ag-sh-head'), tw = el('div', 'ag-sh-tw'), act = el('div', 'ag-sh-act');
    tw.appendChild(el('span', 'ag-sh-dot'));
    var title = el('h2', '', 'AgArmor Control Sheet'); title.id = 'aero-sheet-title'; tw.appendChild(title);
    var refreshBtn = mkBtn('ag-sh-btn', 'Refresh', function () { haptic('tick'); refreshStatus(); });
    var closeBtn = mkBtn('ag-sh-btn', 'Close', function () { haptic('tick'); closeSheet(); });
    act.appendChild(refreshBtn); act.appendChild(closeBtn); head.appendChild(tw); head.appendChild(act); sheet.appendChild(head);

    var statSec = el('section', 'ag-sh-sec'), grid = el('div', 'ag-stat-grid');
    statSec.appendChild(el('div', 'ag-sh-lbl', 'Live Status'));
    var statCore = mkStat('Core', true, false), statApex = mkStat('Apex / Frame', false, false);
    var statShaped = mkStat('Shaped / Reframed', true, false), statSteps = mkStat('Steps / Hooks', true, false);
    var statUp = mkStat('Upstream IP', true, true); statUp.card.style.display = 'none';
    grid.appendChild(statCore.card); grid.appendChild(statApex.card); grid.appendChild(statShaped.card); grid.appendChild(statSteps.card); grid.appendChild(statUp.card);
    statSec.appendChild(grid);
    var statusMsg = el('div', 'ag-status-msg', ''); statusMsg.style.display = 'none'; statSec.appendChild(statusMsg);
    var rpcBox = el('div', 'ag-rpc-box ag-mono'); rpcBox.style.display = 'none'; statSec.appendChild(rpcBox);
    sheet.appendChild(statSec);

    var ctrlSec = el('section', 'ag-sh-sec'), list = el('div', 'ag-ctrl-list');
    ctrlSec.appendChild(el('div', 'ag-sh-lbl', 'Workspace Controls'));
    function addRow(label, sub, btns, wide) {
      var card = el('div', 'ag-ctrl-card' + (wide ? ' ag-ctrl-col' : '')), info = el('div'), seg = el('div', wide ? 'ag-seg-4' : 'ag-seg');
      info.appendChild(el('div', 'ag-row-lbl', label));
      if (sub) info.appendChild(el('div', 'ag-row-sub', sub));
      for (var i = 0; i < btns.length; i++) seg.appendChild(btns[i]);
      card.appendChild(info); card.appendChild(seg); list.appendChild(card);
    }

    var skinBtns = [];
    for (var k = 0; k < SKINS.length; k++) {
      (function (skinId, lbl) {
        skinBtns.push(mkBtn('ag-seg-btn', lbl, function () { haptic('tick'); applyTheme(skinId, true); syncControls(); }));
      })(SKINS[k], SKIN_LABELS[k]);
    }
    addRow('Theme', '4 calibrated AgArmor skins', skinBtns, true);

    var densCozy = mkBtn('ag-seg-btn', 'Cozy', function () { haptic('tick'); applyDensity('cozy', true); syncControls(); });
    var densCompact = mkBtn('ag-seg-btn', 'Compact', function () { haptic('tick'); applyDensity('compact', true); syncControls(); });
    addRow('Density', 'Message spacing mode', [densCozy, densCompact], false);

    var scaleBtns = [];
    for (var s = 0; s < SCALES.length; s++) {
      (function (val, lbl) { scaleBtns.push(mkBtn('ag-seg-btn', lbl, function () { haptic('tick'); applyFontScale(val, true); syncControls(); })); })(SCALES[s], SCALE_LABELS[s]);
    }
    addRow('Font Scale', 'Typography scale factor', scaleBtns, true);

    var desktopBtn = mkBtn('ag-tog-btn', 'Off', function () {
      if (!hasDesktopBridge()) return;
      haptic('tick'); try { window.Android.setDesktopMode(!readDesktopMode()); } catch (_) {} syncControls();
    });
    addRow('Desktop Mode', 'WebView viewport layout', [desktopBtn], false);

    var swipeBtn = mkBtn('ag-tog-btn', 'On', function () {
      haptic('tick'); var next = !readSwipeEnabled();
      if (window.__agSwipeNav && typeof window.__agSwipeNav.setEnabled === 'function') window.__agSwipeNav.setEnabled(next);
      else lsSet('aero_swipe_enabled', next ? 'true' : 'false');
      syncControls();
    });
    addRow('Swipe Nav', 'Horizontal edge navigation', [swipeBtn], false);

    var hapticsBtn = mkBtn('ag-tog-btn', 'On', function () {
      var next = !readHapticsEnabled();
      if (window.__agHaptics && typeof window.__agHaptics.setEnabled === 'function') window.__agHaptics.setEnabled(next);
      else lsSet('aero_haptics_enabled', next ? 'true' : 'false');
      if (next) haptic('light'); syncControls();
    });
    addRow('Haptics', 'Tactile feedback pulses', [hapticsBtn], false);

    var findBtn = mkBtn('ag-sh-btn', 'Find in Chat', function () {
      haptic('tick');
      closeSheet();
      if (window.__agChatSearch && typeof window.__agChatSearch.open === 'function') window.__agChatSearch.open();
    });
    findBtn.setAttribute('aria-label', 'Find in Chat');
    addRow('Chat Search', 'Highlight & jump matches', [findBtn], false);

    ctrlSec.appendChild(list); sheet.appendChild(ctrlSec); overlay.appendChild(sheet); document.body.appendChild(overlay);
    overlay.addEventListener('click', function (ev) { if (ev.target === overlay) closeSheet(); });
    bindHandleDrag(handle, sheet);
    ui = {
      overlay: overlay, sheet: sheet, refreshBtn: refreshBtn, closeBtn: closeBtn,
      statCore: statCore, statApex: statApex, statShaped: statShaped, statSteps: statSteps,
      statUp: statUp, statusMsg: statusMsg, rpcBox: rpcBox,
      skinBtns: skinBtns, densCozy: densCozy, densCompact: densCompact, scaleBtns: scaleBtns, desktopBtn: desktopBtn, swipeBtn: swipeBtn, hapticsBtn: hapticsBtn, findBtn: findBtn
    };
    return ui;
  }

  function openSheet() {
    if (!buildSheet()) return false;
    lastFocused = (document.activeElement && document.activeElement !== document.body) ? document.activeElement : document.getElementById('aero-pill');
    sheetOpen = true; syncControls();
    ui.overlay.style.opacity = ''; ui.overlay.classList.add('ag-open'); ui.overlay.setAttribute('aria-hidden', 'false');
    syncPillAria(); refreshStatus();
    try { ui.closeBtn.focus(); } catch (_) {}
    return true;
  }
  function closeSheet() {
    if (!sheetOpen) return false;
    sheetOpen = false; var d = drag; drag = null; try { if (d && d.el && d.el.hasPointerCapture && d.el.hasPointerCapture(d.id)) d.el.releasePointerCapture(d.id); } catch (_) {}
    if (ui) {
      ui.overlay.classList.remove('ag-open'); ui.overlay.setAttribute('aria-hidden', 'true'); ui.overlay.style.opacity = '';
      ui.sheet.classList.remove('ag-dragging'); ui.sheet.style.transform = '';
    }
    syncPillAria();
    var restore = lastFocused; lastFocused = null;
    try { if (restore && restore.isConnected !== false && typeof restore.focus === 'function') restore.focus(); } catch (_) {}
    return true;
  }
  function toggleSheet() { return sheetOpen ? closeSheet() : openSheet(); }
  function isOpen() { return sheetOpen; }

  applyTheme(readTheme(), false);
  applyDensity(readDensity(), false);
  applyFontScale(readFontScale(), false);

  document.addEventListener('click', function (ev) {
    var t = ev && ev.target;
    if (!t || t.nodeType !== 1 || !t.closest || !t.closest('#aero-pill')) return;
    ev.preventDefault(); ev.stopImmediatePropagation();
    var toast = document.getElementById('aero-toast');
    if (toast && toast.classList) toast.classList.remove('show');
    haptic('tick'); toggleSheet();
  }, true);

  document.addEventListener('keydown', function (ev) {
    if (sheetOpen && ev && (ev.key === 'Escape' || ev.keyCode === 27)) { ev.preventDefault(); closeSheet(); }
  });

  window.__agControlSheet = {
    installed: true, open: openSheet, close: closeSheet, toggle: toggleSheet,
    isOpen: isOpen, refreshStatus: refreshStatus, getPrefs: getPrefs, setTheme: function (s) { var r = applyTheme(s, true); syncControls(); return r; }
  };

  if (!window.__AG_BACK_SYNC__) {
    window.__AG_BACK_SYNC__ = true;
    window.__agBackHandler = function () {
      try {
        if (window.__agMediaLightbox && typeof window.__agMediaLightbox.isOpen === 'function' && window.__agMediaLightbox.isOpen()) {
          if (typeof window.__agMediaLightbox.close === 'function') window.__agMediaLightbox.close();
          haptic('tick'); return 'lightbox';
        }
        if (window.__agControlSheet && typeof window.__agControlSheet.isOpen === 'function' && window.__agControlSheet.isOpen()) {
          if (typeof window.__agControlSheet.close === 'function') window.__agControlSheet.close();
          haptic('tick'); return 'sheet';
        }
        if (window.__agChatSearch && typeof window.__agChatSearch.isOpen === 'function' && window.__agChatSearch.isOpen()) {
          if (typeof window.__agChatSearch.close === 'function') window.__agChatSearch.close();
          haptic('tick'); return 'search';
        }
        if (window.__agSwipeNav && typeof window.__agSwipeNav.cancelGesture === 'function' && window.__agSwipeNav.cancelGesture()) return 'gesture';
      } catch (_) {}
      return 'none';
    };
  }
})();

