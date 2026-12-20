/**
 * patches/accent_themes.js - UX-17 Aero Control Sheet Live Diagnostics & Custom Accent Presets:
 *   - Persisted CSS custom-property accent presets (midnight, emerald, amber, rose) in dark & light modes
 *   - Injects Accent Palette, Quick Search toggle, and Live Diagnostics + Copy card into #aero-sheet
 *   - Pure ES5 IIFE, textContent-only DOM, zero polling, zero layout thrash, sanitized diagnostics export
 */
(function () {
  'use strict';
  if (window.__AG_ACCENT_THEMES__) return;
  window.__AG_ACCENT_THEMES__ = true;

  var STYLE_ID = 'aero-accent-themes-style', STORAGE_KEY = 'aero_accent_preset';
  var OVERLAY_ID = 'aero-sheet-overlay', STATUS_URL = '/__agarmor_status', UI_ATTR = 'data-aero-accent-ui';
  var DEFAULT_ID = 'midnight', COPY_RESET_MS = 1500, TOAST_MS = 1800;

  var PRESET_LIST = [
    { id: 'midnight', label: 'Midnight', name: 'Aero Midnight', dark: ['#7da6ff', '#ae9aff', '#f2a6c8', 'rgba(125,166,255,0.26)', '#cfe0ff', 'rgba(125,166,255,0.52)'], light: ['#0284c7', '#6366f1', '#ec4899', 'rgba(2,132,199,0.14)', '#0284c7', 'rgba(2,132,199,0.38)', '#0369a1'] },
    { id: 'emerald', label: 'Emerald', name: 'Emerald Terminal', dark: ['#34d399', '#2dd4bf', '#a7f3d0', 'rgba(52,211,153,0.22)', '#a7f3d0', 'rgba(52,211,153,0.48)'], light: ['#059669', '#0d9488', '#10b981', 'rgba(5,150,105,0.13)', '#059669', 'rgba(5,150,105,0.35)', '#047857'] },
    { id: 'amber', label: 'Amber', name: 'Amber Dusk', dark: ['#fbbf24', '#fb923c', '#f472b6', 'rgba(251,191,36,0.22)', '#fde68a', 'rgba(251,191,36,0.48)'], light: ['#d97706', '#ea580c', '#db2777', 'rgba(217,119,6,0.13)', '#d97706', 'rgba(217,119,6,0.35)', '#b45309'] },
    { id: 'rose', label: 'Rose', name: 'Rose Quartz', dark: ['#f472b6', '#c084fc', '#7da6ff', 'rgba(244,114,182,0.22)', '#fbcfe8', 'rgba(244,114,182,0.48)'], light: ['#db2777', '#9333ea', '#2563eb', 'rgba(219,39,119,0.13)', '#db2777', 'rgba(219,39,119,0.35)', '#be123c'] }
  ];
  var PRESET_MAP = {};
  for (var pi = 0; pi < PRESET_LIST.length; pi++) PRESET_MAP[PRESET_LIST[pi].id] = PRESET_LIST[pi];

  var currentPreset = DEFAULT_ID, cachedStatus = null, statusFetching = false;
  var bodyObserver = null, overlayObserver = null, watchedOverlay = null, toastTimer = 0, ui = null;

  function lsGet(k) { try { return window.localStorage ? window.localStorage.getItem(k) : null; } catch (_) { return null; } }
  function lsSet(k, v) { try { if (window.localStorage) window.localStorage.setItem(k, String(v)); } catch (_) {} }
  function syncNativeAccent(preset) { try { if (window.Android && typeof window.Android.setAccent === 'function') window.Android.setAccent(preset); } catch (_) {} }
  function readNativeAccent() { try { return (window.Android && typeof window.Android.getAccent === 'function') ? window.Android.getAccent() : null; } catch (_) { return null; } }
  function haptic(kind) { try { if (window.__agHaptics && typeof window.__agHaptics.trigger === 'function') window.__agHaptics.trigger(kind || 'tick'); } catch (_) {} }
  function cleanInt(v) { var n = parseInt(v, 10); return isFinite(n) && n >= 0 ? n : 0; }
  function setPressed(node, on) { if (node) node.setAttribute('aria-pressed', on ? 'true' : 'false'); }
  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined && text !== null) n.textContent = String(text);
    return n;
  }
  function cleanStr(v, maxLen) {
    var s = String(v == null ? '' : v).replace(/[\x00-\x1f\x7f]+/g, ' ').replace(/\s+/g, ' ').replace(/^\s+|\s+$/g, '').replace(/https?:\/\/\S+/gi, '[redacted-url]').replace(/\?[^\s]+/g, '');
    return (maxLen && s.length > maxLen) ? s.slice(0, maxLen) : s;
  }
  function normalizePreset(id) { var norm = typeof id === 'string' ? id.replace(/^\s+|\s+$/g, '').toLowerCase() : ''; return Object.prototype.hasOwnProperty.call(PRESET_MAP, norm) ? norm : DEFAULT_ID; }
  function readTheme() {
    var r = document.documentElement;
    if (r && r.classList) { if (r.classList.contains('light')) return 'light'; if (r.classList.contains('dark')) return 'dark'; }
    return lsGet('aero_theme_mode') === 'light' ? 'light' : 'dark';
  }

  function buildPresetVars() {
    var lines = [], i, p, d, l, selD, selL;
    for (i = 0; i < PRESET_LIST.length; i++) {
      p = PRESET_LIST[i]; d = p.dark; l = p.light;
      selD = p.id === DEFAULT_ID
        ? 'html:not(.light),html.dark,html:not(.light)[data-aero-accent="midnight"],html.dark[data-aero-accent="midnight"]'
        : 'html:not(.light)[data-aero-accent="' + p.id + '"],html.dark[data-aero-accent="' + p.id + '"]';
      selL = p.id === DEFAULT_ID
        ? 'html.light,html.light[data-aero-accent="midnight"]'
        : 'html.light[data-aero-accent="' + p.id + '"]';
      lines.push(selD + '{--aero-accent:' + d[0] + ';--aero-accent-2:' + d[1] + ';--aero-accent-3:' + d[2] + ';--aero-accent-soft:' + d[3] + ';--aero-accent-border:' + d[4] + ';--aero-accent-glow:' + d[5] + ';}');
      lines.push(selL + '{--aero-accent:' + l[0] + ';--aero-accent-2:' + l[1] + ';--aero-accent-3:' + l[2] + ';--aero-accent-soft:' + l[3] + ';--aero-accent-border:' + l[4] + ';--aero-accent-glow:' + l[5] + ';--aero-accent-ink:' + l[6] + ';}');
    }
    return lines.join('\n');
  }

  function buildStyles() {
    return [
      buildPresetVars(),
      '#aero-pill .aero-dot,.ag-sh-dot{background:linear-gradient(135deg,var(--aero-accent),var(--aero-accent-2),var(--aero-accent-3));box-shadow:0 0 8px var(--aero-accent-glow);}',
      '#aero-steps-card:not(.ag-all-done) #aero-steps-dot{background:linear-gradient(135deg,var(--aero-accent),var(--aero-accent-2),var(--aero-accent-3))!important;box-shadow:0 0 7px var(--aero-accent-glow);}',
      'html:not(.light) #aero-reading-bar-fill,html.dark #aero-reading-bar-fill,html.light #aero-reading-bar-fill{background:linear-gradient(90deg,var(--aero-accent) 0%,var(--aero-accent-2) 52%,var(--aero-accent-3) 100%);box-shadow:0 0 8px var(--aero-accent-glow);}',
      'html:not(.light) blockquote,html.dark blockquote,html.light blockquote{border-left-color:var(--aero-accent);}',
      'html:not(.light) .ag-seg-btn[aria-pressed="true"],html.dark .ag-seg-btn[aria-pressed="true"],html:not(.light) .ag-tog-btn[aria-pressed="true"],html.dark .ag-tog-btn[aria-pressed="true"]{background:var(--aero-accent-soft);border-color:var(--aero-accent-border);color:#fff;}',
      'html.light .ag-seg-btn[aria-pressed="true"],html.light .ag-tog-btn[aria-pressed="true"]{background:var(--aero-accent-soft);border-color:var(--aero-accent-border);color:var(--aero-accent-ink,var(--aero-accent));}',
      'html:not(.light) .ag-sh-btn:focus-visible,html.dark .ag-sh-btn:focus-visible,html.light .ag-sh-btn:focus-visible,html:not(.light) .ag-seg-btn:focus-visible,html.dark .ag-seg-btn:focus-visible,html.light .ag-seg-btn:focus-visible,html:not(.light) .ag-tog-btn:focus-visible,html.dark .ag-tog-btn:focus-visible,html.light .ag-tog-btn:focus-visible,.ag-accent-btn:focus-visible,#aero-chat-search .aero-search-input:focus-visible,#aero-chat-search .aero-search-btn:focus-visible{outline:2px solid var(--aero-accent);outline-offset:2px;}',
      'html:not(.light) .aero-search-hit.ag-active,html.dark .aero-search-hit.ag-active{outline:1.5px solid var(--aero-accent-3);}html.light .aero-search-hit.ag-active{outline:1.5px solid var(--aero-accent);}',
      'html:not(.light) #aero-pill.aero-haptic-ack,html.dark #aero-pill.aero-haptic-ack,html:not(.light) #aero-scroll-fab.aero-haptic-ack,html.dark #aero-scroll-fab.aero-haptic-ack{box-shadow:0 0 0 2px var(--aero-accent-glow),0 0 12px var(--aero-accent-soft);}',
      'html.light #aero-pill.aero-haptic-ack,html.light #aero-scroll-fab.aero-haptic-ack{box-shadow:0 0 0 2px var(--aero-accent-glow),0 0 10px var(--aero-accent-soft);}',
      '.ag-accent-ui{display:flex;flex-direction:column;gap:8px;width:100%;}.ag-accent-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:6px;width:100%;}',
      '.ag-accent-btn{display:inline-flex;align-items:center;justify-content:flex-start;gap:8px;min-height:40px;padding:0 11px;border-radius:12px;border:1px solid transparent;font-family:inherit;font-size:12px;font-weight:600;cursor:pointer;touch-action:manipulation;box-sizing:border-box;transition:background-color 140ms ease,border-color 140ms ease,color 140ms ease;}',
      'html:not(.light) .ag-accent-btn,html.dark .ag-accent-btn{background:rgba(147,183,255,0.07);border-color:rgba(147,183,255,0.18);color:#edf3ff;}html.light .ag-accent-btn{background:rgba(15,23,42,0.04);border-color:rgba(15,23,42,0.12);color:#0f172a;}',
      'html:not(.light) .ag-accent-btn[aria-pressed="true"],html.dark .ag-accent-btn[aria-pressed="true"]{background:var(--aero-accent-soft);border-color:var(--aero-accent-border);color:#fff;}html.light .ag-accent-btn[aria-pressed="true"]{background:var(--aero-accent-soft);border-color:var(--aero-accent-border);color:var(--aero-accent-ink,var(--aero-accent));}',
      '.ag-accent-dot{width:10px;height:10px;border-radius:50%;flex:0 0 10px;}.ag-accent-dot[data-swatch="midnight"]{background:linear-gradient(135deg,#7da6ff,#ae9aff,#f2a6c8);}.ag-accent-dot[data-swatch="emerald"]{background:linear-gradient(135deg,#34d399,#2dd4bf,#a7f3d0);}.ag-accent-dot[data-swatch="amber"]{background:linear-gradient(135deg,#fbbf24,#fb923c,#f472b6);}.ag-accent-dot[data-swatch="rose"]{background:linear-gradient(135deg,#f472b6,#c084fc,#7da6ff);}',
      '.ag-diag-head{display:flex;align-items:center;justify-content:space-between;gap:8px;width:100%;}.ag-diag-copy{flex:0 0 auto;min-height:40px;}.ag-diag-summary{font-size:11px;line-height:1.45;word-break:break-word;margin-top:2px;}',
      'html:not(.light) .ag-diag-summary,html.dark .ag-diag-summary{color:#8fa6cf;}html.light .ag-diag-summary{color:#475569;}',
      '@media (prefers-reduced-motion:reduce){.ag-accent-btn{transition:none!important;}}'
    ].join('\n');
  }

  function injectStyles() {
    if (document.getElementById(STYLE_ID)) return;
    var st = document.createElement('style'); st.id = STYLE_ID; st.textContent = buildStyles();
    (document.head || document.documentElement).appendChild(st);
  }

  function showToast(msg) {
    var clean = cleanStr(msg, 120);
    if (!clean || !document.body) return;
    var toast = document.getElementById('aero-toast');
    if (!toast) { toast = document.createElement('div'); toast.id = 'aero-toast'; document.body.appendChild(toast); }
    toast.textContent = clean; toast.classList.add('show');
    if (toastTimer) window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(function () { toastTimer = 0; if (toast) toast.classList.remove('show'); }, TOAST_MS);
  }

  function readConnState() { try { if (window.__agConnHud && typeof window.__agConnHud.getState === 'function') return cleanStr(window.__agConnHud.getState(), 24) || 'unknown'; } catch (_) {} return 'n/a'; }
  function readMsgCount() { try { if (window.__agMsgActions && typeof window.__agMsgActions.getCount === 'function') return cleanInt(window.__agMsgActions.getCount()); } catch (_) {} return 0; }
  function readReadingProgress() {
    try {
      if (window.__agReadingBar && typeof window.__agReadingBar.getProgress === 'function') {
        var p = Number(window.__agReadingBar.getProgress());
        if (isFinite(p)) return Math.round(Math.max(0, Math.min(1, p)) * 100) + '%';
      }
    } catch (_) {}
    return 'n/a';
  }
  function readActiveOverlays() {
    try {
      if (window.__agLayoutHarmony && typeof window.__agLayoutHarmony.getActiveOverlays === 'function') {
        var ov = window.__agLayoutHarmony.getActiveOverlays() || {}, names = [];
        for (var k in ov) if (Object.prototype.hasOwnProperty.call(ov, k) && ov[k]) names.push(cleanStr(k, 24));
        return names.length ? names.join(',') : 'none';
      }
    } catch (_) {}
    return 'n/a';
  }
  function readPrefsSafe() {
    var out = { theme: readTheme(), density: lsGet('aero_density') === 'compact' ? 'compact' : 'cozy', fontScale: parseFloat(lsGet('aero_font_scale') || '1') || 1, swipeEnabled: !(lsGet('aero_swipe_enabled') === '0' || lsGet('aero_swipe_enabled') === 'false'), hapticsEnabled: !(lsGet('aero_haptics_enabled') === '0' || lsGet('aero_haptics_enabled') === 'false') };
    try {
      if (window.__agControlSheet && typeof window.__agControlSheet.getPrefs === 'function') {
        var p = window.__agControlSheet.getPrefs();
        if (p) {
          out.theme = p.theme === 'light' ? 'light' : 'dark';
          out.density = p.density === 'compact' ? 'compact' : 'cozy';
          out.fontScale = isFinite(Number(p.fontScale)) ? Number(p.fontScale) : out.fontScale;
          out.swipeEnabled = !!p.swipeEnabled; out.hapticsEnabled = !!p.hapticsEnabled;
        }
      }
    } catch (_) {}
    return out;
  }

  function sanitizeStatus(raw) {
    if (!raw || typeof raw !== 'object') return null;
    return { coreVersion: cleanStr(raw.coreVersion || 'unknown', 24), port: cleanInt(raw.port), plugins: cleanInt(raw.plugins), shaped: cleanInt(raw.shaped), reframed: cleanInt(raw.reframed), stepsStripped: cleanInt(raw.stepsStripped), hooksHandled: cleanInt(raw.hooksHandled) };
  }
  function fetchStatusOnDemand() {
    if (statusFetching || typeof window.fetch !== 'function') return;
    statusFetching = true;
    try {
      window.fetch(STATUS_URL, { cache: 'no-store', credentials: 'same-origin' })
        .then(function (r) { return (r && r.ok) ? r.json() : null; })
        .then(function (j) { if (j) cachedStatus = sanitizeStatus(j); })
        .catch(function () {})
        .then(function () { statusFetching = false; refreshUi(); });
    } catch (_) { statusFetching = false; }
  }

  function readUaSummary() {
    var ua = '';
    try { ua = (navigator && navigator.userAgent) ? String(navigator.userAgent) : ''; } catch (_) {}
    var am = /Android\s+([0-9.]+)/i.exec(ua), cm = /(?:Chrome|CriOS)\/([0-9.]+)/i.exec(ua), parts = ['AgArmor Android WebView'];
    if (am) parts.push('Android ' + cleanStr(am[1], 12));
    if (cm) parts.push('WebView/' + cleanStr(cm[1], 16));
    return parts.join(' | ');
  }
  function readViewportTag() {
    var w = Math.round(window.innerWidth || 0), h = Math.round(window.innerHeight || 0), dpr = Math.round((window.devicePixelRatio || 1) * 100) / 100;
    return w + 'x' + h + '@' + dpr;
  }
  function buildSummaryLine() {
    return readViewportTag() + ' \u00b7 ' + readTheme() + ' \u00b7 ' + currentPreset + ' \u00b7 conn:' + readConnState() + ' \u00b7 msgs:' + readMsgCount();
  }
  function getDiagnostics() {
    var p = readPrefsSafe();
    var lines = [
      'AgArmor Live Diagnostics', 'App: ' + readUaSummary(), 'Viewport: ' + readViewportTag(),
      'Prefs: theme=' + p.theme + ', accent=' + currentPreset + ', density=' + p.density + ', fontScale=' + p.fontScale + ', swipe=' + (p.swipeEnabled ? 'on' : 'off') + ', haptics=' + (p.hapticsEnabled ? 'on' : 'off'),
      'Runtime: conn=' + readConnState() + ', reading=' + readReadingProgress() + ', msgs=' + readMsgCount() + ', overlays=' + readActiveOverlays()
    ];
    lines.push(cachedStatus
      ? ('Proxy: core=v' + cachedStatus.coreVersion + ', port=' + cachedStatus.port + ', plugins=' + cachedStatus.plugins + ', shaped=' + cachedStatus.shaped + ', reframed=' + cachedStatus.reframed + ', stepsStripped=' + cachedStatus.stepsStripped + ', hooksHandled=' + cachedStatus.hooksHandled)
      : 'Proxy: unavailable');
    return lines.join('\n');
  }

  function fallbackCopy(text) {
    var ta = null;
    try {
      ta = document.createElement('textarea'); ta.value = text; ta.setAttribute('readonly', '');
      ta.style.cssText = 'position:fixed;top:-9999px;left:-9999px;opacity:0;';
      (document.body || document.documentElement).appendChild(ta);
      ta.select(); ta.setSelectionRange(0, text.length);
      return !!document.execCommand('copy');
    } catch (_) { return false; }
    finally { if (ta && ta.parentNode) ta.parentNode.removeChild(ta); }
  }
  function writeClipboard(text, done) {
    if (navigator && navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      try { navigator.clipboard.writeText(text).then(function () { done(true); }, function () { done(fallbackCopy(text)); }); return; } catch (_) {}
    }
    done(fallbackCopy(text));
  }
  function setCopyBtnState(ok) {
    if (!ui || !ui.copyBtn) return;
    var btn = ui.copyBtn;
    if (btn._agDiagTimer) window.clearTimeout(btn._agDiagTimer);
    btn.textContent = ok ? 'Copied' : 'Failed';
    btn._agDiagTimer = window.setTimeout(function () { btn._agDiagTimer = 0; if (btn) btn.textContent = 'Copy Diagnostics'; }, COPY_RESET_MS);
  }
  function copyDiagnostics() {
    if (!cachedStatus) fetchStatusOnDemand();
    writeClipboard(getDiagnostics(), function (ok) { setCopyBtnState(ok); haptic(ok ? 'light' : 'error'); showToast(ok ? 'Diagnostics copied' : 'Copy failed'); });
    return true;
  }

  function setPreset(id, persist) {
    var valid = normalizePreset(id); currentPreset = valid;
    if (document.documentElement) document.documentElement.setAttribute('data-aero-accent', valid);
    if (persist !== false) lsSet(STORAGE_KEY, valid);
    syncNativeAccent(valid);
    refreshUi(); return valid;
  }
  function getPreset() { return currentPreset; }
  function listPresets() {
    var out = [], i, p;
    for (i = 0; i < PRESET_LIST.length; i++) { p = PRESET_LIST[i]; out.push({ id: p.id, label: p.label, name: p.name }); }
    return out;
  }

  function refreshUi() {
    if (!ui) return;
    for (var i = 0; i < ui.swatches.length; i++) setPressed(ui.swatches[i].btn, ui.swatches[i].id === currentPreset);
    var hasSearch = !!(window.__agChatSearch && typeof window.__agChatSearch.open === 'function' && typeof window.__agChatSearch.close === 'function');
    if (hasSearch) {
      var open = typeof window.__agChatSearch.isOpen === 'function' && !!window.__agChatSearch.isOpen();
      ui.searchBtn.disabled = false; ui.searchBtn.removeAttribute('aria-disabled');
      ui.searchBtn.textContent = open ? 'Close' : 'Open'; setPressed(ui.searchBtn, open);
    } else {
      ui.searchBtn.disabled = true; ui.searchBtn.setAttribute('aria-disabled', 'true');
      ui.searchBtn.textContent = 'Unavailable'; setPressed(ui.searchBtn, false);
    }
    ui.diagSummary.textContent = buildSummaryLine();
  }

  function mountSheetUi(overlay) {
    if (!overlay) return;
    var sheet = overlay.querySelector('#aero-sheet'), list = sheet ? sheet.querySelector('.ag-ctrl-list') : null;
    if (!list) return;
    if (list.querySelector('[' + UI_ATTR + '="1"]')) { refreshUi(); return; }

    var wrap = el('div', 'ag-accent-ui'); wrap.setAttribute(UI_ATTR, '1');
    var accentCard = el('div', 'ag-ctrl-card ag-ctrl-col'), accentInfo = el('div');
    accentInfo.appendChild(el('div', 'ag-row-lbl', 'Accent Palette')); accentInfo.appendChild(el('div', 'ag-row-sub', 'Custom glass accent preset'));
    var grid = el('div', 'ag-accent-grid'); grid.setAttribute('role', 'group'); grid.setAttribute('aria-label', 'Accent preset');
    var swatches = [];
    for (var i = 0; i < PRESET_LIST.length; i++) {
      (function (preset) {
        var btn = el('button', 'ag-accent-btn'); btn.type = 'button'; btn.setAttribute('data-accent-id', preset.id);
        var dot = el('span', 'ag-accent-dot'); dot.setAttribute('data-swatch', preset.id); dot.setAttribute('aria-hidden', 'true');
        btn.appendChild(dot); btn.appendChild(el('span', '', preset.label));
        btn.addEventListener('click', function () { haptic('tick'); setPreset(preset.id, true); });
        grid.appendChild(btn); swatches.push({ id: preset.id, btn: btn });
      })(PRESET_LIST[i]);
    }
    accentCard.appendChild(accentInfo); accentCard.appendChild(grid); wrap.appendChild(accentCard);

    var searchCard = el('div', 'ag-ctrl-card'), searchInfo = el('div'), searchSeg = el('div', 'ag-seg');
    searchInfo.appendChild(el('div', 'ag-row-lbl', 'Quick Search')); searchInfo.appendChild(el('div', 'ag-row-sub', 'Toggle in-chat search bar'));
    var searchBtn = el('button', 'ag-tog-btn', 'Open'); searchBtn.type = 'button'; searchBtn.setAttribute('aria-label', 'Toggle Quick Search');
    searchBtn.addEventListener('click', function () {
      if (!window.__agChatSearch) return;
      var open = typeof window.__agChatSearch.isOpen === 'function' && !!window.__agChatSearch.isOpen();
      haptic('tick');
      if (open) { if (typeof window.__agChatSearch.close === 'function') window.__agChatSearch.close(); refreshUi(); }
      else {
        if (window.__agControlSheet && typeof window.__agControlSheet.close === 'function') window.__agControlSheet.close();
        if (typeof window.__agChatSearch.open === 'function') window.__agChatSearch.open();
      }
    });
    searchSeg.appendChild(searchBtn); searchCard.appendChild(searchInfo); searchCard.appendChild(searchSeg); wrap.appendChild(searchCard);

    var diagCard = el('div', 'ag-ctrl-card ag-ctrl-col'), diagHead = el('div', 'ag-diag-head'), diagInfo = el('div');
    diagInfo.appendChild(el('div', 'ag-row-lbl', 'Live Diagnostics')); diagInfo.appendChild(el('div', 'ag-row-sub', 'Sanitized workspace snapshot'));
    var copyBtn = el('button', 'ag-sh-btn ag-diag-copy', 'Copy Diagnostics'); copyBtn.type = 'button'; copyBtn.setAttribute('aria-label', 'Copy diagnostics');
    copyBtn.addEventListener('click', function () { copyDiagnostics(); });
    diagHead.appendChild(diagInfo); diagHead.appendChild(copyBtn);
    var diagSummary = el('div', 'ag-diag-summary ag-mono', '');
    diagCard.appendChild(diagHead); diagCard.appendChild(diagSummary); wrap.appendChild(diagCard);

    list.appendChild(wrap);
    sheet.addEventListener('click', function () { refreshUi(); }, { passive: true });
    ui = { wrap: wrap, swatches: swatches, searchBtn: searchBtn, copyBtn: copyBtn, diagSummary: diagSummary };
    refreshUi();
  }

  function watchOverlay(overlay) {
    if (!overlay) return;
    mountSheetUi(overlay);
    if (watchedOverlay === overlay) return;
    if (overlayObserver) { try { overlayObserver.disconnect(); } catch (_) {} overlayObserver = null; }
    watchedOverlay = overlay;
    if (typeof window.MutationObserver !== 'function') return;
    overlayObserver = new MutationObserver(function () {
      mountSheetUi(overlay);
      if (overlay.classList && overlay.classList.contains('ag-open')) { refreshUi(); fetchStatusOnDemand(); }
    });
    try { overlayObserver.observe(overlay, { attributes: true, attributeFilter: ['class'] }); } catch (_) {}
  }

  function startBodyObserver() {
    if (!document.body) return;
    var existing = document.getElementById(OVERLAY_ID);
    if (existing) watchOverlay(existing);
    if (bodyObserver || typeof window.MutationObserver !== 'function') return;
    bodyObserver = new MutationObserver(function (mutations) {
      for (var i = 0; i < mutations.length; i++) {
        var added = mutations[i].addedNodes;
        for (var j = 0; added && j < added.length; j++) {
          if (added[j] && added[j].nodeType === 1 && added[j].id === OVERLAY_ID) { watchOverlay(added[j]); return; }
        }
      }
    });
    try { bodyObserver.observe(document.body, { childList: true }); } catch (_) {}
  }

  injectStyles();
  var initPreset = lsGet(STORAGE_KEY);
  if (!initPreset || !String(initPreset).replace(/^\s+|\s+$/g, '')) initPreset = readNativeAccent();
  setPreset(initPreset, false);
  window.addEventListener('storage', function (ev) { if (ev && ev.key === STORAGE_KEY) setPreset(ev.newValue, false); }, { passive: true });
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState !== 'hidden' && watchedOverlay && watchedOverlay.classList && watchedOverlay.classList.contains('ag-open')) refreshUi();
  }, { passive: true });
  if (document.readyState === 'loading' || !document.body) document.addEventListener('DOMContentLoaded', startBodyObserver, { once: true, passive: true });
  else startBodyObserver();

  window.__agAccentThemes = { installed: true, getPreset: getPreset, setPreset: setPreset, listPresets: listPresets, getDiagnostics: getDiagnostics, copyDiagnostics: copyDiagnostics, refreshUi: refreshUi };
})();

