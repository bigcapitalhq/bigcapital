import { NS } from '@/constants/classes';

const THEME_STORAGE_KEY = 'theme';

/**
 * Switches between the light and dark theme, and remembers the choice for the
 * next visit (read back by the script in `index.html`).
 */
export function setDarkTheme(dark: boolean) {
  document.documentElement.classList.toggle(`${NS}-dark`, dark);
  document.body.classList.toggle(`${NS}-dark`, dark);

  try {
    localStorage.setItem(THEME_STORAGE_KEY, dark ? 'dark' : 'light');
  } catch {
    // Storage can be blocked; the theme still applies to this page.
  }
}
