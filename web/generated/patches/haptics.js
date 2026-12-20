/**
 * patches/haptics.js - UX-04 Native Haptic Bridge & Web Tactile Feedback:
 *   - Exposes window.__agHaptics with 45ms throttle, style allow-list, and localStorage toggle
 *   - Dispatches via window.Android.haptic -> window.AndroidBridge.haptic -> navigator.vibrate
 *   - Wires swipe-threshold edge tick (#aero-swipe-pill .ag-ready) and key UI/Aero taps
 *   - Adds brief dark/light tactile acknowledgement pulse (.aero-haptic-ack) with reduced-motion guard
 */
(function () {
  'use strict';
  if (window.__AG_HAPTICS__) return;
  window.__AG_HAPTICS__ = true;

  var STYLE_ID = 'aero-haptics-style';
  var STORAGE_KEY = 'aero_haptics_enabled';
  var THROTTLE_MS = 45;
  var PULSE_MS = 140;
  var ACK_CLASS = 'aero-haptic-ack';
  var SEND_LABEL_RE = /\b(send|submit)\b/i;

  var ALLOWED_STYLES = {
    tick: 8,
    light: 14,
    medium: 24,
    success: [12, 48, 18],
    error: [22, 40, 22, 40, 16]
  };

  var TAP_TICK_SEL = '#aero-pill,#aero-steps-head,[role="tab"],[role="menuitem"],[data-aero-code-bar] button,[data-aero-code-expand]';
  var AERO_PULSE_SEL = '#aero-pill,#aero-steps-head,[data-aero-code-bar] button,[data-aero-code-expand],#aero-scroll-fab';

  var enabled = readStoredEnabled();
  var lastTriggerMs = 0;
  var lastStyle = '';
  var swipeObserver = null;
  var bodyObserver = null;
  var pillWasReady = false;

  function readStoredEnabled() {
    try {
      var raw = window.localStorage && window.localStorage.getItem(STORAGE_KEY);
      if (raw === '0' || raw === 'false') return false;
      if (raw === '1' || raw === 'true') return true;
    } catch (_) {}
    return true;
  }

  function writeStoredEnabled(val) {
    try {
      if (window.localStorage) window.localStorage.setItem(STORAGE_KEY, val ? 'true' : 'false');
    } catch (_) {}
  }

  function normalizeStyle(style) {
    if (typeof style !== 'string') return 'light';
    var norm = style.replace(/^\s+|\s+$/g, '').toLowerCase();
    return Object.prototype.hasOwnProperty.call(ALLOWED_STYLES, norm) ? norm : 'light';
  }

  function injectStyles() {
    if (document.getElementById(STYLE_ID)) return;
    var st = document.createElement('style');
    st.id = STYLE_ID;
    st.textContent = [
      'html:not(.light) .' + ACK_CLASS + ',html.dark .' + ACK_CLASS + '{box-shadow:0 0 0 2px rgba(125,166,255,0.42),0 0 12px rgba(174,154,255,0.22);transition:box-shadow 140ms ease-out;}',
      'html.light .' + ACK_CLASS + '{box-shadow:0 0 0 2px rgba(2,132,199,0.34),0 0 10px rgba(2,132,199,0.16);transition:box-shadow 140ms ease-out;}',
      '@media (prefers-reduced-motion:reduce){.' + ACK_CLASS + '{transition:none!important;}}'
    ].join('\n');
    (document.head || document.documentElement).appendChild(st);
  }

  function pulseControl(el) {
    if (!el || !el.classList) return;
    try {
      if (el.__agHapticTimer) {
        window.clearTimeout(el.__agHapticTimer);
        el.__agHapticTimer = 0;
      }
      el.classList.add(ACK_CLASS);
      el.__agHapticTimer = window.setTimeout(function () {
        el.__agHapticTimer = 0;
        try { el.classList.remove(ACK_CLASS); } catch (_) {}
      }, PULSE_MS);
    } catch (_) {}
  }

  function trigger(style) {
    if (!enabled) return false;
    var now = Date.now();
    if (now - lastTriggerMs < THROTTLE_MS) return false;
    var norm = normalizeStyle(style);
    lastTriggerMs = now;
    lastStyle = norm;
    try {
      if (window.Android && typeof window.Android.haptic === 'function') {
        window.Android.haptic(norm);
        return true;
      }
      if (window.AndroidBridge && typeof window.AndroidBridge.haptic === 'function') {
        window.AndroidBridge.haptic(norm);
        return true;
      }
      if (navigator && typeof navigator.vibrate === 'function') {
        navigator.vibrate(ALLOWED_STYLES[norm]);
        return true;
      }
    } catch (_) {}
    return false;
  }

  function setEnabled(flag) {
    enabled = !!flag;
    writeStoredEnabled(enabled);
    return enabled;
  }

  function isEnabled() {
    return enabled;
  }

  function getLastStyle() {
    return lastStyle;
  }

  function isSendButton(target) {
    var btn = target.closest('button');
    if (!btn || btn.disabled) return false;
    if (btn.closest('[data-aero-code-bar]') || btn.hasAttribute('data-aero-code-expand')) return false;
    var type = (btn.getAttribute('type') || '').toLowerCase();
    if (type === 'submit' && btn.closest('.surface-composer,.surface-composer-card,form,footer')) {
      return true;
    }
    var label = (btn.getAttribute('aria-label') || '') + ' ' +
                (btn.getAttribute('title') || '') + ' ' +
                (btn.getAttribute('data-testid') || '');
    return SEND_LABEL_RE.test(label);
  }

  function onDocumentClick(ev) {
    var target = ev && ev.target;
    if (!target || target.nodeType !== 1 || !target.closest) return;
    try {
      var aeroEl = target.closest(AERO_PULSE_SEL);
      if (aeroEl) pulseControl(aeroEl);
      if (isSendButton(target)) {
        trigger('medium');
        return;
      }
      if (target.closest(TAP_TICK_SEL)) {
        trigger('tick');
      }
    } catch (_) {}
  }

  function attachSwipePillObserver(pill) {
    if (!pill || swipeObserver || typeof MutationObserver !== 'function') return false;
    pillWasReady = pill.classList.contains('ag-ready');
    swipeObserver = new MutationObserver(function () {
      var isReady = pill.classList.contains('ag-ready');
      if (!pillWasReady && isReady) trigger('tick');
      pillWasReady = isReady;
    });
    try {
      swipeObserver.observe(pill, { attributes: true, attributeFilter: ['class'] });
      return true;
    } catch (_) {
      swipeObserver = null;
      return false;
    }
  }

  function watchForSwipePill() {
    var existing = document.getElementById('aero-swipe-pill');
    if (existing) {
      attachSwipePillObserver(existing);
      return;
    }
    if (!document.body || bodyObserver || typeof MutationObserver !== 'function') return;
    bodyObserver = new MutationObserver(function () {
      var pill = document.getElementById('aero-swipe-pill');
      if (pill) {
        if (bodyObserver) {
          bodyObserver.disconnect();
          bodyObserver = null;
        }
        attachSwipePillObserver(pill);
      }
    });
    try {
      bodyObserver.observe(document.body, { childList: true });
    } catch (_) {
      bodyObserver = null;
    }
  }

  function init() {
    injectStyles();
    document.addEventListener('click', onDocumentClick, { capture: true, passive: true });
    if (document.readyState === 'loading' || !document.body) {
      document.addEventListener('DOMContentLoaded', watchForSwipePill, { once: true, passive: true });
    } else {
      watchForSwipePill();
    }
  }

  init();

  window.__agHaptics = {
    installed: true,
    trigger: trigger,
    setEnabled: setEnabled,
    isEnabled: isEnabled,
    getLastStyle: getLastStyle,
    test: trigger
  };
})();

