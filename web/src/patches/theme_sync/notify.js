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
