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
