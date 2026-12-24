(function(){
/**
 * patches/theme_sync/config.js - 4-skin host theme state and guard.
 */
'use strict';

if (window.__agThemeSync && window.__agThemeSync.__installed) {
  return;
}

var doc = window.document;
var hostTheme = window.__AG_HOST_SKIN__ || window.__AG_HOST_THEME__ || 'dark';

var state = {
  installed: false,
  last: null,
  notifications: 0,
  observer: null,
  storageBound: false,
  hasAndroid: false
};

/**
 * patches/theme_sync/resolve.js - resolve active 4-skin AgArmor theme (light|dark|neon|mint).
 */
function resolveTheme() {
  if (window.__agSkin && typeof window.__agSkin.get === 'function') {
    return window.__agSkin.get();
  }
  var root = doc && doc.documentElement;
  var attr = root && root.getAttribute ? root.getAttribute('data-ag-skin') : '';
  if (attr === 'light' || attr === 'dark' || attr === 'neon' || attr === 'mint') {
    return attr;
  }
  try {
    var stored = localStorage.getItem('aero_theme_skin');
    if (stored === 'light' || stored === 'dark' || stored === 'neon' || stored === 'mint') {
      return stored;
    }
    var legacy = localStorage.getItem('aero_theme_mode');
    if (legacy === 'light') return 'light';
  } catch (e) {}
  if (window.__AG_HOST_SKIN__ === 'light' || window.__AG_HOST_SKIN__ === 'neon' || window.__AG_HOST_SKIN__ === 'mint') {
    return window.__AG_HOST_SKIN__;
  }
  if (window.__AG_RESOLVED_THEME__ === 'light') return 'light';
  return 'dark';
}

/**
 * patches/theme_sync/notify.js - sync active 4-skin classes and notify native Android.
 */
function applySkinClasses(skin) {
  var isLight = skin === 'light';
  try {
    var root = doc && doc.documentElement;
    if (root) {
      if (root.getAttribute('data-ag-skin') !== skin) root.setAttribute('data-ag-skin', skin);
      if (root.classList) {
        if (isLight) {
          if (root.classList.contains('dark')) root.classList.remove('dark');
          if (!root.classList.contains('light')) root.classList.add('light');
        } else {
          if (root.classList.contains('light')) root.classList.remove('light');
          if (!root.classList.contains('dark')) root.classList.add('dark');
        }
      }
      var targetScheme = isLight ? 'light' : 'dark';
      if (root.style.colorScheme !== targetScheme) root.style.colorScheme = targetScheme;
    }
    var body = doc && doc.body;
    if (body && body.classList) {
      if (isLight) {
        if (body.classList.contains('theme-dark')) body.classList.remove('theme-dark');
        if (!body.classList.contains('theme-light')) body.classList.add('theme-light');
      } else {
        if (body.classList.contains('theme-light')) body.classList.remove('theme-light');
        if (!body.classList.contains('theme-dark')) body.classList.add('theme-dark');
      }
    }
  } catch (e) { /* ignore */ }
}

function notify() {
  var skin = resolveTheme();
  applySkinClasses(skin);
  if (skin === state.last) return skin;
  state.last = skin;
  state.notifications++;
  try {
    localStorage.setItem('aero_theme_skin', skin);
    localStorage.setItem('aero_theme_mode', skin === 'light' ? 'light' : 'dark');
  } catch (e) {}
  try {
    if (window.Android) {
      state.hasAndroid = true;
      if (typeof window.Android.setAccent === 'function') {
        window.Android.setAccent(skin);
      } else if (typeof window.Android.setThemeByUser === 'function') {
        window.Android.setThemeByUser(skin);
      } else if (typeof window.Android.setTheme === 'function') {
        window.Android.setTheme(skin);
      }
      if (typeof window.Android.onVisualThemeChanged === 'function') {
        window.Android.onVisualThemeChanged(skin);
      }
    }
  } catch (e) { /* never throw into JS */ }
  return skin;
}

/**
 * patches/theme_sync/install.js - observe skin/storage changes and sync native Android.
 */
function install() {
  if (state.installed) return;
  state.installed = true;

  if (window.MutationObserver && doc.documentElement) {
    try {
      state.observer = new MutationObserver(function () { notify(); });
      state.observer.observe(doc.documentElement, {
        attributes: true, attributeFilter: ['data-ag-skin', 'class']
      });
      if (doc.body) {
        state.observer.observe(doc.body, {
          attributes: true, attributeFilter: ['class']
        });
      } else if (doc.addEventListener) {
        doc.addEventListener('DOMContentLoaded', function () {
          if (doc.body && state.observer) {
            try {
              state.observer.observe(doc.body, {
                attributes: true, attributeFilter: ['class']
              });
            } catch (e) { /* ignore */ }
            notify();
          }
        });
      }
    } catch (e) { /* ignore */ }
  }

  try {
    if (!state.storageBound) {
      window.addEventListener('storage', function () { notify(); }, false);
      state.storageBound = true;
    }
  } catch (e) { /* ignore */ }

  window.__agOnSystemThemeChanged = function () { notify(); };
  notify();
}

/**
 * patches/theme_sync/public-api.js - expose probe and start.
 */
window.__agThemeSync = {
  __installed: true,
  getTheme: resolveTheme,
  sync: notify,
  probe: function () {
    return {
      installed: state.installed,
      theme: resolveTheme(),
      last: state.last,
      notifications: state.notifications,
      hostTheme: hostTheme,
      hasAndroid: state.hasAndroid,
      observers: state.observer ? 1 : 0
    };
  }
};

if (doc && doc.readyState === 'loading') {
  doc.addEventListener('DOMContentLoaded', install);
} else {
  install();
}


})();
