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
