import { Button, Callout, Intent, Spinner } from '@blueprintjs/core';
import intl from 'react-intl-universal';
import styles from './SalesChannels.module.scss';
import type { ChannelAction } from '@/hooks/query/sales-channels/queries';
import type { ApiError } from 'openapi-typescript-fetch';
import { authorizationErrorMessage } from '@/ee/sales-channels/woocommerce/authorization';

/**
 * Displays a safe server explanation or a localized fallback for network failures.
 */
export function errorMessage(error: unknown, action: ChannelAction) {
  const authorizationError = authorizationErrorMessage(error);
  if (authorizationError) return authorizationError;
  const { status, data } = error as ApiError;
  const message = data?.errors?.[0]?.message ?? data?.message;
  if (status === 409 && action.type === 'authorize' && !action.version)
    return intl.get('sales_channels.duplicate_store');
  if (status && status < 500 && typeof message === 'string') return message;
  if (action.type === 'record' && action.action === 'undo')
    return intl.get('sales_channels.undo_error');
  if (action.type === 'finish' && action.approved)
    return intl.get('sales_channels.authorization_failed');
  return intl.get('sales_channels.error');
}

/**
 * Keeps both the connection directory and register retryable after network errors.
 */
export function ChannelLoading({
  query,
}: {
  query: { isFetching: boolean; refetch: () => Promise<unknown> };
}) {
  /**
   * Retry only the failed query.
   */
  function retry() {
    void query.refetch();
  }
  if (query.isFetching) return <Spinner size={30} className={styles.loading} />;
  return (
    <Callout intent={Intent.DANGER} className={styles.loading}>
      {intl.get('sales_channels.load_error')}{' '}
      <Button small onClick={retry}>
        {intl.get('sales_channels.retry')}
      </Button>
    </Callout>
  );
}
