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
