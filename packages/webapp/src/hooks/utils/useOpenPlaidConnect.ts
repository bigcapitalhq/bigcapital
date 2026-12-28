import { Intent } from '@blueprintjs/core';
import { useCallback } from 'react';
import intl from 'react-intl-universal';
import { useGetPlaidLinkToken } from '../query';
import { useSetBankingPlaidToken } from '../state/banking';
import type { ApiError } from 'openapi-typescript-fetch';
import { AppToaster } from '@/components';

/**
 * Leaves subscription warnings to the global handler when access changes during linking.
 */
export function showPlaidConnectionError(error: unknown) {
  const errors = (error as ApiError | undefined)?.data?.errors;
  if (
    Array.isArray(errors) &&
    errors.some(
      /**
       * Both paid-only and inactive responses already link to Billing.
       */
      (entry) =>
        entry.type === 'ORGANIZATION.SUBSCRIPTION.PAID_REQUIRED' ||
        entry.type === 'ORGANIZATION.SUBSCRIPTION.INACTIVE',
    )
  ) {
    return;
  }
  AppToaster.show({
    message: intl.get('something_went_wrong'),
    intent: Intent.DANGER,
  });
}

/**
 * Requests a link token to open the bank connection dialog.
 */
export const useOpenPlaidConnect = () => {
  const { mutateAsync: getPlaidLinkToken, isPending: isLoading } =
    useGetPlaidLinkToken();
  const setPlaidId = useSetBankingPlaidToken();

  /**
   * Starts Plaid Link only after the server authorizes this organization.
   */
  const openPlaidAsync = useCallback(async () => {
    try {
      const res = await getPlaidLinkToken();
      setPlaidId((res as { link_token: string }).link_token);
    } catch (error) {
      showPlaidConnectionError(error);
    }
  }, [getPlaidLinkToken, setPlaidId]);

  return { openPlaidAsync, isPlaidLoading: isLoading };
};
