import { store } from '@/store/create-store';
import { getCookie, removeCookie } from '@/utils';

/**
 * Cookies that belong to the authenticated session. The locale cookie is
 * intentionally excluded: it is a user preference, not an auth credential.
 */
const AUTH_COOKIE_NAMES = [
  'token',
  'authenticated_user_id',
  'organization_id',
  'tenant_id',
] as const;

let isHandlingUnauthorized = false;

/**
 * Retrieves the authentication token currently used by API requests.
 */
export function getAuthToken(): string | null {
  return store.getState().authentication.token || getCookie('token', null);
}

/**
 * Removes the auth cookies of the current session.
 */
export function clearAuthSessionCookies(): void {
  AUTH_COOKIE_NAMES.forEach((name) => removeCookie(name));
}

/**
 * Handles an unauthorized (401) API response by cleaning up the expired
 * session and taking the user back to the login page.
 *
 * The handler only runs when a token is present: a 401 without a token
 * (e.g. a failed sign-in on the auth pages) must not touch the session.
 * The module-level flag keeps parallel 401s from clearing/redirecting more
 * than once.
 */
export function handleUnauthorized(): void {
  if (isHandlingUnauthorized || !getAuthToken()) {
    return;
  }
  isHandlingUnauthorized = true;

  clearAuthSessionCookies();
  window.location.assign('/auth/login');
}
