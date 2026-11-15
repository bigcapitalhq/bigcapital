// Applies the saved appearance before first paint so the page never flashes
// the wrong theme. Loaded as a classic (blocking) script at the top of <body>.
// Keep the rules in sync with `resolveTheme` in src/utils/theme-preference.ts.
(function () {
  let preference = 'system';
  try {
    preference = localStorage.getItem('theme') || 'system';
  } catch (error) {
    // Storage can be unavailable (e.g. blocked site data); keep the default.
  }
  const systemPrefersDark =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-color-scheme: dark)').matches;

  // An explicit choice wins; anything else (system, missing, unknown) follows the OS.
  let isDark =
    preference === 'light'
      ? false
      : preference === 'dark'
        ? true
        : systemPrefersDark;

  // Payment portal pages are always light.
  if (window.location.pathname.startsWith('/payment')) {
    isDark = false;
  }
  document.documentElement.classList.toggle('bp6-dark', isDark);
  document.body.classList.toggle('bp6-dark', isDark);
})();
