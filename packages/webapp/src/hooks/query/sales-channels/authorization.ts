import type { ApiFetcher } from '@bigcapital/sdk-ts';
import type { History } from 'history';

const prefix = 'bigcapital.woocommerce.authorization.';
const token = /^[a-f0-9]{64}$/;

export class AuthorizationStorageError extends Error {}
export class AuthorizationOriginError extends Error {}

/** Keeps the verifier in this tab and sends the browser to the selected store. */
export async function startAuthorization(
  api: ApiFetcher,
  store: { storeUrl: string; name: string; version: number },
) {
  const authorize = api
    .path('/api/sales-channels/woocommerce/authorize')
    .method('post')
    .create();
  const { data } = await authorize(store);
  const { authorizationUrl, flowId, verifier } = data;
  const url = new URL(authorizationUrl);
  const returnUrl = new URL(url.searchParams.get('return_url') ?? '');
  if (
    !['https:', 'http:'].includes(url.protocol) ||
    !['https:', 'http:'].includes(returnUrl.protocol) ||
    url.origin !== new URL(store.storeUrl).origin ||
    url.username ||
    url.password ||
    !token.test(flowId) ||
    !token.test(verifier)
  ) {
    throw new Error('Invalid WooCommerce authorization response.');
  }
  if (returnUrl.origin !== window.location.origin) {
    throw new AuthorizationOriginError(returnUrl.origin);
  }
  try {
    // An abandoned approval should no longer work after starting a new one.
    for (const key of Object.keys(sessionStorage)) {
      if (key.startsWith(prefix)) sessionStorage.removeItem(key);
    }
    sessionStorage.setItem(prefix + flowId, verifier);
  } catch {
    throw new AuthorizationStorageError();
  }
  window.location.assign(url.href);
}

/** Clears the return parameters and consumes the matching verifier just once. */
export function consumeAuthorizationReturn(history: History) {
  const { location } = history;
  const params = new URLSearchParams(location.search);
  const markers = params.getAll('woocommerce');
  if (!markers.includes('return')) return;

  const ids = params.getAll('user_id');
  const results = params.getAll('success');
  params.delete('woocommerce');
  params.delete('provider');
  params.delete('user_id');
  params.delete('success');
  history.replace({ ...location, search: params.toString() });

  const flowId = ids[0];
  const result = results[0];
  if (
    markers.length !== 1 ||
    ids.length !== 1 ||
    !token.test(flowId) ||
    results.length !== 1 ||
    (result !== '1' && result !== '0')
  ) {
    return null;
  }

  try {
    const verifier = sessionStorage.getItem(prefix + flowId);
    sessionStorage.removeItem(prefix + flowId);
    if (!verifier || !token.test(verifier)) return null;
    return { flowId, verifier, approved: result === '1' };
  } catch {
    return null;
  }
}
