/**
 * patches/conn_hud.js - UX-09 Live Core & Network Connection HUD:
 *   - Monitors /__agarmor_alive (and confirms proxy via /__agarmor_status on degradation/recovery)
 *   - Stays completely hidden while healthy; surfaces sleek frosted reconnect pill only on issues
 *   - Adaptive visibility-aware one-shot setTimeout cadence, dark/light themes, pure ES5
 */
(function () {
  'use strict';
  if (window.__AG_CONN_HUD__) return;
  window.__AG_CONN_HUD__ = true;

  var STYLE_ID = 'aero-conn-hud-style', PILL_ID = 'aero-conn-pill';
  var ALIVE_URL = '/__agarmor_alive', STATUS_URL = '/__agarmor_status';
  var PROBE_TIMEOUT_MS = 3500, HEALTHY_MS = 15000, RECOVER_FLASH_MS = 2200;
  var BACKOFF_MS = [3000, 6000, 12000, 20000];

  var state = 'healthy', failCount = 0, backoffIdx = 0;
  var dismissed = false, inFlight = false, checkingLabel = false, probeSeq = 0;
  var pollTimer = null, recoverTimer = null, activeCtrl = null, pillEl = null, labelEl = null;

  function isHiddenDoc() { try { return document.visibilityState === 'hidden'; } catch (_) { return false; } }
  function isNavigatorOffline() { try { return typeof navigator !== 'undefined' && navigator.onLine === false; } catch (_) { return false; } }
  function triggerHaptic(kind) {
    try { if (window.__agHaptics && typeof window.__agHaptics.trigger === 'function') window.__agHaptics.trigger(kind); } catch (_) {}
  }

  function buildStyles() {
    var P = '#' + PILL_ID;
    var font = "'Aero Comfortaa','Comfortaa',system-ui,-apple-system,sans-serif";
    return [
      '@keyframes aero-conn-pulse{0%,100%{opacity:1;transform:scale(1);}50%{opacity:.45;transform:scale(.82);}}',
      P + '{position:fixed;top:calc(max(10px, env(safe-area-inset-top)) + 36px);left:50%;transform:translate3d(-50%,-8px,0);z-index:2147482989;max-width:calc(100vw - 32px);min-height:34px;padding:6px 12px;border-radius:999px;display:inline-flex;align-items:center;gap:7px;box-sizing:border-box;font-family:' + font + ';font-size:12px;font-weight:600;line-height:1.2;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;cursor:pointer;touch-action:manipulation;-webkit-tap-highlight-color:transparent;user-select:none;-webkit-user-select:none;opacity:0;pointer-events:none;backdrop-filter:blur(12px) saturate(140%);-webkit-backdrop-filter:blur(12px) saturate(140%);transition:opacity 180ms ease,transform 180ms ease;}',
      P + '.ag-visible{opacity:1;pointer-events:auto;transform:translate3d(-50%,0,0);}',
      P + ' .aero-conn-dot{width:6px;height:6px;border-radius:999px;flex:0 0 auto;}',
      P + ' .aero-conn-label{overflow:hidden;text-overflow:ellipsis;}',
      P + '.ag-degraded .aero-conn-dot,' + P + '.ag-offline .aero-conn-dot,' + P + '.ag-checking .aero-conn-dot{animation:aero-conn-pulse 1.5s ease-in-out infinite;}',
      'html:not(.light) ' + P + ',html.dark ' + P + '{background:rgba(15,23,44,0.90);color:#edf3ff;box-shadow:0 8px 24px rgba(4,8,20,0.48);border:1px solid rgba(147,183,255,0.28);}',
      'html:not(.light) ' + P + '.ag-degraded,html.dark ' + P + '.ag-degraded,html:not(.light) ' + P + '.ag-offline,html.dark ' + P + '.ag-offline{border:1px solid rgba(242,166,200,0.46);}',
      'html:not(.light) ' + P + '.ag-degraded .aero-conn-dot,html.dark ' + P + '.ag-degraded .aero-conn-dot,html:not(.light) ' + P + '.ag-offline .aero-conn-dot,html.dark ' + P + '.ag-offline .aero-conn-dot{background:#f2a6c8;box-shadow:0 0 8px rgba(242,166,200,0.65);}',
      'html:not(.light) ' + P + '.ag-recovering,html.dark ' + P + '.ag-recovering{border:1px solid rgba(126,224,184,0.46);}',
      'html:not(.light) ' + P + '.ag-recovering .aero-conn-dot,html.dark ' + P + '.ag-recovering .aero-conn-dot{background:#7ee0b8;box-shadow:0 0 8px rgba(126,224,184,0.60);}',
      'html:not(.light) ' + P + ':focus-visible,html.dark ' + P + ':focus-visible{outline:2px solid #7da6ff;outline-offset:2px;}',
      'html.light ' + P + '{background:rgba(255,255,255,0.94);color:#0f172a;box-shadow:0 8px 22px rgba(15,23,42,0.16);border:1px solid rgba(15,23,42,0.16);}',
      'html.light ' + P + '.ag-degraded,html.light ' + P + '.ag-offline{border:1px solid rgba(225,29,72,0.34);}',
      'html.light ' + P + '.ag-degraded .aero-conn-dot,html.light ' + P + '.ag-offline .aero-conn-dot{background:#e11d48;box-shadow:0 0 6px rgba(225,29,72,0.38);}',
      'html.light ' + P + '.ag-recovering{border:1px solid rgba(5,150,105,0.34);}',
      'html.light ' + P + '.ag-recovering .aero-conn-dot{background:#059669;box-shadow:0 0 6px rgba(5,150,105,0.35);}',
      'html.light ' + P + ':focus-visible{outline:2px solid #0284c7;outline-offset:2px;}',
      '@media (prefers-reduced-motion:reduce){' + P + ',' + P + ' .aero-conn-dot{animation:none!important;transition:none!important;}}'
    ].join('\n');
  }

  function injectStyles() {
    if (document.getElementById(STYLE_ID)) return;
    var st = document.createElement('style');
    st.id = STYLE_ID; st.textContent = buildStyles();
    (document.head || document.documentElement).appendChild(st);
  }

  function ensurePill() {
    if (pillEl && pillEl.parentNode) return pillEl;
    if (!document.body) return null;
    injectStyles();
    var existing = document.getElementById(PILL_ID);
    if (existing) { pillEl = existing; labelEl = existing.querySelector('.aero-conn-label'); return pillEl; }
    var btn = document.createElement('button');
    btn.id = PILL_ID; btn.type = 'button';
    btn.setAttribute('role', 'status'); btn.setAttribute('aria-live', 'polite');
    btn.setAttribute('aria-atomic', 'true'); btn.setAttribute('aria-hidden', 'true');
    var dot = document.createElement('span');
    dot.className = 'aero-conn-dot'; dot.setAttribute('aria-hidden', 'true');
    var lbl = document.createElement('span');
    lbl.className = 'aero-conn-label';
    btn.appendChild(dot); btn.appendChild(lbl);
    btn.addEventListener('click', onPillTap, { passive: true });
    document.body.appendChild(btn);
    pillEl = btn; labelEl = lbl;
    return pillEl;
  }

  function labelForState() {
    if (checkingLabel) return 'Reconnecting\u2026';
    if (state === 'offline') return 'Offline \u00b7 Tap to retry';
    if (state === 'degraded') return 'Core reconnecting \u00b7 Tap to retry';
    if (state === 'recovering') return 'Back online';
    return '';
  }

  function render() {
    var el = ensurePill();
    if (!el) return;
    var show = !dismissed && state !== 'healthy';
    el.classList.toggle('ag-visible', show);
    el.classList.toggle('ag-offline', state === 'offline');
    el.classList.toggle('ag-degraded', state === 'degraded');
    el.classList.toggle('ag-recovering', state === 'recovering');
    el.classList.toggle('ag-checking', checkingLabel);
    el.setAttribute('aria-hidden', show ? 'false' : 'true');
    el.tabIndex = show ? 0 : -1;
    if (labelEl) labelEl.textContent = show ? labelForState() : '';
  }

  function clearPoll() { if (pollTimer !== null) { clearTimeout(pollTimer); pollTimer = null; } }
  function clearRecoverTimer() { if (recoverTimer !== null) { clearTimeout(recoverTimer); recoverTimer = null; } }
  function abortActive() {
    var ctrl = activeCtrl;
    activeCtrl = null;
    try { if (ctrl) ctrl.abort(); } catch (_) {}
  }

  function nextDelayMs() {
    if ((state === 'healthy' || state === 'recovering') && failCount === 0) return HEALTHY_MS;
    var idx = backoffIdx < BACKOFF_MS.length ? backoffIdx : (BACKOFF_MS.length - 1);
    return BACKOFF_MS[idx];
  }

  function scheduleNext() {
    clearPoll();
    if (isHiddenDoc()) return;
    var delay = nextDelayMs();
    if ((state === 'degraded' || state === 'offline') && backoffIdx < BACKOFF_MS.length - 1) backoffIdx += 1;
    pollTimer = setTimeout(function () { pollTimer = null; runProbe(false); }, delay);
  }

  function fetchWithTimeout(url, asJson, done) {
    if (typeof window.fetch !== 'function') { done(false, null, 'no-fetch'); return; }
    var settled = false;
    var ctrl = (typeof AbortController === 'function') ? new AbortController() : null;
    activeCtrl = ctrl;
    var tid = setTimeout(function () {
      if (settled) return;
      settled = true;
      if (activeCtrl === ctrl) activeCtrl = null;
      try { if (ctrl) ctrl.abort(); } catch (_) {}
      done(false, null, 'timeout');
    }, PROBE_TIMEOUT_MS);
    function finish(ok, val, err) {
      if (settled) return;
      settled = true;
      clearTimeout(tid);
      if (activeCtrl === ctrl) activeCtrl = null;
      done(ok, val, err);
    }
    var opts = { method: 'GET', cache: 'no-store', credentials: 'same-origin' };
    if (ctrl) opts.signal = ctrl.signal;
    try {
      window.fetch(url, opts).then(function (res) {
        if (!res || res.status !== 200) { finish(false, null, 'http'); return; }
        return (asJson ? res.json() : res.text()).then(
          function (payload) { finish(true, payload, null); },
          function () { finish(false, null, 'parse'); }
        );
      }, function () { finish(false, null, 'network'); });
    } catch (_) { finish(false, null, 'throw'); }
  }

  function markHealthy() {
    var wasUnhealthy = (state === 'degraded' || state === 'offline');
    failCount = 0; backoffIdx = 0; checkingLabel = false; dismissed = false;
    if (wasUnhealthy) {
      clearRecoverTimer();
      state = 'recovering';
      render();
      recoverTimer = setTimeout(function () {
        recoverTimer = null;
        if (state === 'recovering') { state = 'healthy'; render(); }
      }, RECOVER_FLASH_MS);
    } else if (state !== 'recovering') {
      state = 'healthy';
      render();
    }
    scheduleNext();
  }

  function markFailure(kind, immediate) {
    checkingLabel = false;
    clearRecoverTimer();
    failCount += 1;
    var prev = state;
    if (immediate || failCount >= 2 || state === 'degraded' || state === 'offline') {
      state = kind;
      if (prev !== state) dismissed = false;
    }
    render();
    scheduleNext();
  }

  function runProbe(forceStatus) {
    if (inFlight) return;
    if (isNavigatorOffline()) { backoffIdx = 0; markFailure('offline', true); return; }
    inFlight = true;
    clearPoll();
    var seq = ++probeSeq;
    var needStatusOnOk = !!forceStatus || state === 'degraded' || state === 'offline' || failCount > 0;

    fetchWithTimeout(ALIVE_URL, false, function (ok, txt) {
      if (seq !== probeSeq) return;
      var aliveOk = ok && typeof txt === 'string' && txt.replace(/^\s+|\s+$/g, '') === 'ok';
      if (aliveOk && !needStatusOnOk) { inFlight = false; markHealthy(); return; }
      fetchWithTimeout(STATUS_URL, true, function (stOk, data, errKind) {
        if (seq !== probeSeq) return;
        inFlight = false;
        if (aliveOk) {
          if (stOk && data && data.alive === false) markFailure('degraded', state === 'degraded' || state === 'offline');
          else if (stOk) markHealthy();
          else markFailure(isNavigatorOffline() ? 'offline' : 'degraded', false);
          return;
        }
        if (stOk && data && data.alive === false) markFailure('degraded', false);
        else if (isNavigatorOffline() || errKind === 'network') markFailure('offline', isNavigatorOffline());
        else markFailure('degraded', false);
      });
    });
  }

  function checkNow() {
    dismissed = false; backoffIdx = 0; inFlight = false; probeSeq += 1; abortActive();
    runProbe(true);
    return state;
  }
  function dismiss() {
    dismissed = true; checkingLabel = false; clearRecoverTimer();
    if (state === 'recovering') state = 'healthy';
    render();
  }
  function getState() { return state; }
  function onPillTap() { triggerHaptic('tick'); checkingLabel = true; dismissed = false; render(); checkNow(); }

  function boot() {
    try {
      ensurePill(); render();
      if (isNavigatorOffline()) markFailure('offline', true);
      else if (!isHiddenDoc()) scheduleNext();
    } catch (_) {}
  }

  try {
    document.addEventListener('visibilitychange', function () {
      if (isHiddenDoc()) clearPoll();
      else if (!inFlight) runProbe(false);
    }, { passive: true });
    window.addEventListener('online', function () { backoffIdx = 0; if (!inFlight) runProbe(true); }, { passive: true });
    window.addEventListener('offline', function () {
      backoffIdx = 0; inFlight = false; probeSeq += 1; abortActive(); markFailure('offline', true);
    }, { passive: true });
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot, { passive: true, once: true });
    else boot();
  } catch (_) {}

  window.__agConnHud = { installed: true, getState: getState, checkNow: checkNow, dismiss: dismiss };
})();

