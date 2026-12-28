import { Intent } from '@blueprintjs/core';
import { useEffect } from 'react';
import intl from 'react-intl-universal';
import { useHistory } from 'react-router-dom';
import type { ChannelDialogProps } from '@/containers/Sales/SalesChannels/SalesChannelsPage';
import type { ApiFetcher, components } from '@bigcapital/sdk-ts';
import type { History } from 'history';
import { AppToaster } from '@/components';

const prefix = 'bigcapital.woocommerce.authorization.';
const token = /^[a-f0-9]{64}$/;

class AuthorizationStorageError extends Error {}
class AuthorizationOriginError extends Error {}

/**
 * Keeps the verifier in this tab and sends the browser to the selected store.
 */
export async function startAuthorization(
  api: ApiFetcher,
  store: components['schemas']['AuthorizeWooCommerceDto'],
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
    url.searchParams.get('scope') !== 'read_write' ||
    url.searchParams.get('user_id') !== flowId ||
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

/**
 * Clears the return parameters and consumes the matching verifier just once.
 */
function consumeAuthorizationReturn(history: History) {
  const { location } = history;
  const params = new URLSearchParams(location.search);
  const markers = params.getAll('woocommerce');
  if (!markers.includes('return')) return;

  const ids = params.getAll('user_id');
  const results = params.getAll('success');
  params.delete('woocommerce');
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

/**
 * Explains why a WooCommerce browser approval could not start.
 */
export function authorizationErrorMessage(error: unknown) {
  if (error instanceof AuthorizationOriginError)
    return intl.get('sales_channels.authorization_origin', {
      origin: error.message,
    });
  if (error instanceof AuthorizationStorageError)
    return intl.get('sales_channels.authorization_storage');
}

/**
 * Completes a store approval or cancellation only in the browser tab that started it.
 */
export function useAuthorizationReturn(submit: ChannelDialogProps['submit']) {
  const history = useHistory();
  useEffect(
    /**
     * Read the current location so remounts cannot submit a stale return URL.
     */
    function handleReturn() {
      if (!history.location.search) return;
      const result = consumeAuthorizationReturn(history);
      if (result === undefined) return;
      if (!result) {
        AppToaster.show({
          intent: Intent.WARNING,
          message: intl.get('sales_channels.authorization_invalid'),
        });
        return;
      }
      submit({ type: 'finish', ...result });
    },
    [history, submit],
  );
}
