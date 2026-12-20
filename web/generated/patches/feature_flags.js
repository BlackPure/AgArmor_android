/**
 * patches/feature_flags.js - UX-25 Unified Aero Feature-Flag Toggles inside Control Sheet:
 *   - Instant CSS/API gating for 6 modular Aero UX patches with localStorage persistence
 *   - Collapsible frosted Modules card in #aero-sheet with live count, Reset & Haptics sync
 *   - Pure ES5 IIFE, textContent-only DOM, dark/light + accent parity, passive listeners
 */
(function () {
  'use strict';
  if (window.__AG_FEATURE_FLAGS__) return;
  window.__AG_FEATURE_FLAGS__ = true;

  var STYLE_ID = 'aero-feature-flags-style', OVERLAY_ID = 'aero-sheet-overlay';
  var UI_ATTR = 'data-aero-ff-ui', PANEL_ID = 'aero-ff-panel';
  var OPEN_KEY = 'aero_ff_section_open', HAPTICS_KEY = 'aero_haptics_enabled';
  var FLAGS = [
    { id: 'quick_chips', label: 'Quick Chips', key: 'aero_ff_quick_chips', offClass: 'aero-off-quick-chips' },
    { id: 'reading_bar', label: 'Reading Bar', key: 'aero_ff_reading_bar', offClass: 'aero-off-reading-bar' },
    { id: 'msg_actions', label: 'Msg Actions', key: 'aero_ff_msg_actions', offClass: 'aero-off-msg-actions' },
    { id: 'code_toolbar', label: 'Code Bar', key: 'aero_ff_code_toolbar', offClass: 'aero-off-code-toolbar' },
    { id: 'scroll_fab', label: 'Scroll FAB', key: 'aero_ff_scroll_fab', offClass: 'aero-off-scroll-fab' },
    { id: 'haptics', label: 'Haptics', key: HAPTICS_KEY, offClass: '' }
  ];
  var FLAG_MAP = {};
  for (var fi = 0; fi < FLAGS.length; fi++) FLAG_MAP[FLAGS[fi].id] = FLAGS[fi];

  var bodyObserver = null, overlayObserver = null, watchedOverlay = null, ui = null;
  var sectionOpen = readSectionOpen();

  function lsGet(k) { try { return window.localStorage ? window.localStorage.getItem(k) : null; } catch (_) { return null; } }
  function lsSet(k, v) { try { if (window.localStorage) window.localStorage.setItem(k, String(v)); } catch (_) {} }
  function parseBool(raw) { return !(raw === '0' || raw === 'false'); }
  function readSectionOpen() { var r = lsGet(OPEN_KEY); return r === '1' || r === 'true'; }
  function writeSectionOpen(open) { lsSet(OPEN_KEY, open ? '1' : '0'); }
  function haptic(kind) { try { if (window.__agHaptics && typeof window.__agHaptics.trigger === 'function') window.__agHaptics.trigger(kind || 'tick'); } catch (_) {} }
  function el(tag, cls, text) { var n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined && text !== null) n.textContent = String(text); return n; }
  function getFlagDef(id) { return (typeof id === 'string' && Object.prototype.hasOwnProperty.call(FLAG_MAP, id)) ? FLAG_MAP[id] : null; }

  function isEnabled(id) {
    var def = getFlagDef(id);
    if (!def) return false;
    if (def.id === 'haptics') {
      try { if (window.__agHaptics && typeof window.__agHaptics.isEnabled === 'function') return !!window.__agHaptics.isEnabled(); } catch (_) {}
      return parseBool(lsGet(HAPTICS_KEY));
    }
    return parseBool(lsGet(def.key));
  }

  function applyFlagEffect(def, on) {
    if (!def) return;
    if (def.offClass) {
      try { var r = document.documentElement; if (r && r.classList) r.classList.toggle(def.offClass, !on); } catch (_) {}
    }
    if (def.id === 'reading_bar') {
      try {
        if (!on && window.__agReadingBar && typeof window.__agReadingBar.hide === 'function') window.__agReadingBar.hide();
        else if (on && window.__agReadingBar && typeof window.__agReadingBar.refresh === 'function') window.__agReadingBar.refresh();
      } catch (_) {}
    }
  }

  function syncSheetHapticsRow(on) {
    try {
      var sheet = document.getElementById('aero-sheet');
      if (!sheet) return;
      var cards = sheet.querySelectorAll('.ag-ctrl-list > .ag-ctrl-card');
      for (var i = 0; i < cards.length; i++) {
        var lbl = cards[i].querySelector('.ag-row-lbl');
        if (lbl && lbl.textContent === 'Haptics') {
          var btn = cards[i].querySelector('.ag-tog-btn');
          if (btn) { btn.textContent = on ? 'On' : 'Off'; btn.setAttribute('aria-pressed', on ? 'true' : 'false'); }
          break;
        }
      }
    } catch (_) {}
  }

  function setEnabled(id, value) {
    var def = getFlagDef(id);
    if (!def) return false;
    var on = !!value;
    if (def.id === 'haptics') {
      try {
        if (window.__agHaptics && typeof window.__agHaptics.setEnabled === 'function') window.__agHaptics.setEnabled(on);
        else lsSet(HAPTICS_KEY, on ? 'true' : 'false');
      } catch (_) { lsSet(HAPTICS_KEY, on ? 'true' : 'false'); }
      syncSheetHapticsRow(on);
    } else {
      lsSet(def.key, on ? '1' : '0');
      applyFlagEffect(def, on);
    }
    refreshUi();
    return on;
  }

  function applyAllFlags() {
    for (var i = 0; i < FLAGS.length; i++) {
      var def = FLAGS[i], on = isEnabled(def.id);
      if (def.id === 'haptics') {
        try {
          if (window.__agHaptics && typeof window.__agHaptics.setEnabled === 'function') {
            var stored = parseBool(lsGet(HAPTICS_KEY));
            if (!!window.__agHaptics.isEnabled() !== stored) window.__agHaptics.setEnabled(stored);
            on = !!window.__agHaptics.isEnabled();
          }
        } catch (_) {}
        syncSheetHapticsRow(on);
      } else {
        applyFlagEffect(def, on);
      }
    }
  }

  function getAll() {
    var out = {};
    for (var i = 0; i < FLAGS.length; i++) out[FLAGS[i].id] = isEnabled(FLAGS[i].id);
    return out;
  }

  function resetAll() {
    for (var i = 0; i < FLAGS.length; i++) setEnabled(FLAGS[i].id, true);
    haptic('light');
    return getAll();
  }

  function buildStyles() {
    return [
      'html.aero-off-quick-chips #aero-quick-chips{display:none!important;}',
      'html.aero-off-reading-bar #aero-reading-bar,html.aero-off-reading-bar #aero-reading-bar-depth{display:none!important;}',
      'html.aero-off-msg-actions [data-aero-msg-actions]{display:none!important;}',
      'html.aero-off-code-toolbar [data-aero-code-bar],html.aero-off-code-toolbar [data-aero-code-expand]{display:none!important;}',
      'html.aero-off-code-toolbar .aero-code-pre.aero-code-collapsed{max-height:none!important;overflow:auto!important;}',
      'html.aero-off-code-toolbar .aero-code-pre.aero-code-collapsed::after{display:none!important;}',
      'html.aero-off-code-toolbar .aero-code-pre,html.aero-off-code-toolbar .aero-code-has-expand{border-radius:12px!important;}',
      'html.aero-off-code-toolbar .aero-code-pre.aero-code-has-expand{border-bottom-width:1px!important;border-bottom-style:solid!important;margin-bottom:8px!important;}',
      'html:not(.light).aero-off-code-toolbar .aero-code-pre.aero-code-has-expand,html.dark.aero-off-code-toolbar .aero-code-pre.aero-code-has-expand{border-bottom-color:rgba(147,183,255,.22)!important;}',
      'html.light.aero-off-code-toolbar .aero-code-pre.aero-code-has-expand{border-bottom-color:rgba(15,23,42,.12)!important;}',
      'html.aero-off-scroll-fab #aero-scroll-fab{display:none!important;pointer-events:none!important;}',
      '.ag-ff-head{display:flex;align-items:center;justify-content:space-between;gap:8px;width:100%;}',
      '.ag-ff-head-btn{display:flex;align-items:center;justify-content:space-between;gap:8px;flex:1 1 auto;min-width:0;min-height:40px;padding:4px 6px;margin:-4px -6px;border:1px solid transparent;border-radius:12px;background:transparent;color:inherit;font-family:inherit;text-align:left;cursor:pointer;touch-action:manipulation;-webkit-tap-highlight-color:transparent;box-sizing:border-box;}',
      '.ag-ff-tw{display:flex;flex-direction:column;min-width:0;gap:1px;}.ag-ff-chev{flex:0 0 auto;font-size:13px;line-height:1;opacity:.82;}.ag-ff-head-btn[aria-expanded="true"] .ag-ff-chev{transform:rotate(180deg);}',
      '.ag-ff-reset{flex:0 0 auto;min-height:40px;padding:0 12px;border-radius:12px;font-family:inherit;font-size:12px;font-weight:600;cursor:pointer;touch-action:manipulation;-webkit-tap-highlight-color:transparent;box-sizing:border-box;border:1px solid transparent;}',
      '.ag-ff-panel{width:100%;margin-top:2px;}.ag-ff-panel.ag-ff-collapsed{display:none;}',
      '.ag-ff-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:6px;width:100%;}',
      '.ag-ff-btn{display:flex;align-items:center;justify-content:space-between;gap:6px;min-width:0;min-height:40px;padding:0 10px;border-radius:12px;border:1px solid transparent;font-family:inherit;font-size:12px;font-weight:600;line-height:1.2;cursor:pointer;touch-action:manipulation;-webkit-tap-highlight-color:transparent;box-sizing:border-box;}',
      '.ag-ff-lbl{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;text-align:left;}.ag-ff-state{flex:0 0 auto;font-size:10.5px;font-weight:700;opacity:.84;}',
      'html:not(.light) .ag-ff-btn,html.dark .ag-ff-btn,html:not(.light) .ag-ff-reset,html.dark .ag-ff-reset{background:rgba(147,183,255,.07);border-color:rgba(147,183,255,.18);color:#edf3ff;}',
      'html:not(.light) .ag-ff-btn[aria-pressed="true"],html.dark .ag-ff-btn[aria-pressed="true"]{background:var(--aero-accent-soft,rgba(125,166,255,.26));border-color:var(--aero-accent-border,#cfe0ff);color:#fff;}',
      'html.light .ag-ff-btn,html.light .ag-ff-reset{background:rgba(15,23,42,.04);border-color:rgba(15,23,42,.12);color:#0f172a;}',
      'html.light .ag-ff-btn[aria-pressed="true"]{background:var(--aero-accent-soft,rgba(2,132,199,.14));border-color:var(--aero-accent-border,#0284c7);color:var(--aero-accent-ink,#0369a1);}',
      '.ag-ff-reset:disabled,.ag-ff-reset[aria-disabled="true"]{opacity:.48;cursor:not-allowed;}',
      '.ag-ff-head-btn:focus-visible,.ag-ff-reset:focus-visible,.ag-ff-btn:focus-visible{outline:2px solid var(--aero-accent,#7da6ff);outline-offset:2px;}',
      'html.light .ag-ff-head-btn:focus-visible,html.light .ag-ff-reset:focus-visible,html.light .ag-ff-btn:focus-visible{outline-color:var(--aero-accent,#0284c7);}',
      '@media (prefers-reduced-motion:no-preference){.ag-ff-btn,.ag-ff-reset{transition:background-color 140ms ease,border-color 140ms ease,color 140ms ease;}.ag-ff-chev{transition:transform 160ms ease;}}',
      '@media (prefers-reduced-motion:reduce){.ag-ff-head-btn,.ag-ff-reset,.ag-ff-btn,.ag-ff-chev{transition:none!important;}}'
    ].join('\n');
  }

  function injectStyles() {
    try {
      if (document.getElementById(STYLE_ID)) return;
      var st = document.createElement('style'); st.id = STYLE_ID; st.textContent = buildStyles();
      (document.head || document.documentElement).appendChild(st);
    } catch (_) {}
  }

  function applySectionState(open) {
    if (!ui) return;
    ui.headBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
    ui.panel.hidden = !open;
    if (ui.panel.classList) ui.panel.classList.toggle('ag-ff-collapsed', !open);
  }

  function refreshUi() {
    if (!ui || document.visibilityState === 'hidden') return;
    var active = 0;
    for (var i = 0; i < ui.items.length; i++) {
      var item = ui.items[i], on = isEnabled(item.id);
      if (on) active += 1;
      item.btn.setAttribute('aria-pressed', on ? 'true' : 'false');
      item.state.textContent = on ? 'On' : 'Off';
    }
    var allOn = active === FLAGS.length;
    ui.sub.textContent = active + '/' + FLAGS.length + ' active';
    ui.resetBtn.disabled = allOn;
    ui.resetBtn.hidden = allOn;
    ui.resetBtn.style.display = allOn ? 'none' : '';
    if (allOn) ui.resetBtn.setAttribute('aria-disabled', 'true'); else ui.resetBtn.removeAttribute('aria-disabled');
    applySectionState(sectionOpen);
  }

  function mountSheetUi(overlay) {
    if (!overlay || document.visibilityState === 'hidden') return;
    var sheet = overlay.querySelector('#aero-sheet'), list = sheet ? sheet.querySelector('.ag-ctrl-list') : null;
    if (!list) return;
    if (!sheet._agFfBound) { sheet._agFfBound = true; sheet.addEventListener('click', function () { refreshUi(); }, { passive: true }); }
    if (list.querySelector('[' + UI_ATTR + '="1"]')) { refreshUi(); return; }

    var card = el('div', 'ag-ctrl-card ag-ctrl-col');
    card.setAttribute(UI_ATTR, '1'); card.setAttribute('role', 'region'); card.setAttribute('aria-label', 'Aero Modules');

    var head = el('div', 'ag-ff-head'), headBtn = el('button', 'ag-ff-head-btn'), tw = el('div', 'ag-ff-tw');
    headBtn.type = 'button'; headBtn.setAttribute('aria-controls', PANEL_ID); headBtn.setAttribute('aria-expanded', 'false');
    var sub = el('div', 'ag-row-sub', FLAGS.length + '/' + FLAGS.length + ' active');
    tw.appendChild(el('div', 'ag-row-lbl', 'Modules')); tw.appendChild(sub);
    var chev = el('span', 'ag-ff-chev', '\u25be'); chev.setAttribute('aria-hidden', 'true');
    headBtn.appendChild(tw); headBtn.appendChild(chev);
    headBtn.addEventListener('click', function () { sectionOpen = !sectionOpen; writeSectionOpen(sectionOpen); applySectionState(sectionOpen); haptic('tick'); });

    var resetBtn = el('button', 'ag-ff-reset', 'Reset');
    resetBtn.type = 'button'; resetBtn.setAttribute('aria-label', 'Reset all Aero modules');
    resetBtn.addEventListener('click', function () { resetAll(); });
    head.appendChild(headBtn); head.appendChild(resetBtn);

    var panel = el('div', 'ag-ff-panel ag-ff-collapsed'), grid = el('div', 'ag-ff-grid'), items = [];
    panel.id = PANEL_ID; panel.hidden = true;
    for (var i = 0; i < FLAGS.length; i++) {
      (function (def) {
        var btn = el('button', 'ag-ff-btn'), lbl = el('span', 'ag-ff-lbl', def.label), st = el('span', 'ag-ff-state', 'On');
        btn.type = 'button'; btn.setAttribute('data-ff-key', def.id); btn.setAttribute('aria-label', def.label + ' module'); btn.setAttribute('aria-pressed', 'true');
        btn.appendChild(lbl); btn.appendChild(st);
        btn.addEventListener('click', function () { var next = !isEnabled(def.id); setEnabled(def.id, next); if (def.id !== 'haptics' || next) haptic('tick'); });
        grid.appendChild(btn); items.push({ id: def.id, btn: btn, state: st });
      })(FLAGS[i]);
    }
    panel.appendChild(grid); card.appendChild(head); card.appendChild(panel);

    var anchor = list.querySelector('[data-aero-export-ui="1"]') || list.querySelector('.ag-accent-ui');
    if (anchor && anchor.parentNode === list) list.insertBefore(card, anchor.nextSibling); else list.appendChild(card);
    ui = { card: card, headBtn: headBtn, sub: sub, resetBtn: resetBtn, panel: panel, items: items };
    refreshUi();
  }

  function disconnectObservers() {
    if (bodyObserver) { try { bodyObserver.disconnect(); } catch (_) {} bodyObserver = null; }
    if (overlayObserver) { try { overlayObserver.disconnect(); } catch (_) {} overlayObserver = null; }
    watchedOverlay = null;
  }

  function watchOverlay(overlay) {
    if (!overlay || document.visibilityState === 'hidden') return;
    mountSheetUi(overlay);
    if (watchedOverlay === overlay) return;
    if (overlayObserver) { try { overlayObserver.disconnect(); } catch (_) {} overlayObserver = null; }
    watchedOverlay = overlay;
    if (typeof window.MutationObserver !== 'function') return;
    overlayObserver = new MutationObserver(function () {
      if (document.visibilityState === 'hidden') return;
      mountSheetUi(overlay);
      if (overlay.classList && overlay.classList.contains('ag-open')) { applyAllFlags(); refreshUi(); }
    });
    try { overlayObserver.observe(overlay, { attributes: true, attributeFilter: ['class'] }); } catch (_) {}
  }

  function startBodyObserver() {
    if (!document.body || document.visibilityState === 'hidden') return;
    var existing = document.getElementById(OVERLAY_ID);
    if (existing) watchOverlay(existing);
    if (bodyObserver || typeof window.MutationObserver !== 'function') return;
    bodyObserver = new MutationObserver(function (mutations) {
      if (document.visibilityState === 'hidden') return;
      for (var i = 0; i < mutations.length; i++) {
        var added = mutations[i].addedNodes;
        for (var j = 0; added && j < added.length; j++) if (added[j] && added[j].nodeType === 1 && added[j].id === OVERLAY_ID) { watchOverlay(added[j]); return; }
      }
    });
    try { bodyObserver.observe(document.body, { childList: true }); } catch (_) {}
  }

  function isWatchedKey(key) {
    if (key === null || key === OPEN_KEY || key === HAPTICS_KEY) return true;
    for (var i = 0; i < FLAGS.length; i++) if (FLAGS[i].key === key) return true;
    return false;
  }

  injectStyles();
  applyAllFlags();

  window.addEventListener('storage', function (ev) { if (!ev || isWatchedKey(ev.key)) { if (!ev || ev.key === null || ev.key === OPEN_KEY) sectionOpen = readSectionOpen(); applyAllFlags(); refreshUi(); } }, { passive: true });
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'hidden') { disconnectObservers(); return; }
    applyAllFlags(); startBodyObserver();
    if (watchedOverlay && watchedOverlay.classList && watchedOverlay.classList.contains('ag-open')) refreshUi();
  }, { passive: true });
  if (document.readyState === 'loading' || !document.body) document.addEventListener('DOMContentLoaded', startBodyObserver, { once: true, passive: true });
  else startBodyObserver();

  window.__agFeatureFlags = { installed: true, isEnabled: isEnabled, setEnabled: setEnabled, getAll: getAll, resetAll: resetAll, refreshUi: refreshUi };
})();

