import { Intent } from '@blueprintjs/core';
import { useQueryClient } from '@tanstack/react-query';
import { useCallback } from 'react';
import intl from 'react-intl-universal';
import { subscriptionKeys } from './query/subscription/query-keys';
import { useAuthActions } from './state/authentication';
import { useSetGlobalErrors } from './state/globalErrors';
import type { ApiError } from 'openapi-typescript-fetch';
import { AppToaster } from '@/components/AppToaster';
import { ERROR } from '@/constants/errors';
import { handleUnauthorized } from '@/services/auth-session';
import { isReconciliationLockError } from '@/utils/transaction-errors';

interface InsufficientStockItem {
  itemId: number;
  itemName: string;
  availableQuantity: number;
  requestedQuantity: number;
  warehouseId?: number;
}

interface ApiErrorEntry {
  type?: string;
  message?: string;
  payload?: any;
}

/**
 * Returns a stable callback that translates SDK fetcher rejections into
 * global-error Redux state. Mirrors the response interceptor that used to
 * live on the legacy axios instance (see useRequest.tsx), but adapted to
 * openapi-typescript-fetch's ApiError shape (`error.data` instead of
 * `error.response.data`).
 */
export function useApiFetcherOnError(suppressServerErrorToast = false) {
  const queryClient = useQueryClient();
  const setGlobalErrors = useSetGlobalErrors();
  const { setLogout } = useAuthActions();

  return useCallback(
    /**
     * Report API failures and refresh organization usage when a posting exceeds the limit.
     */
    (error: unknown) => {
      const { status, data } = (error as ApiError) ?? {};
      if (typeof status !== 'number') return;

      if (status >= 500 && !suppressServerErrorToast) {
        setGlobalErrors({ something_wrong: true });
      }
      if (status === 401) {
        setGlobalErrors({ session_expired: true });
        handleUnauthorized();
      }
      if (status === 403) {
        setGlobalErrors({ access_denied: { message: data?.message } });
      }
      if (status === 429) {
        setGlobalErrors({ too_many_requests: true });
      }
      if (status === 400 && Array.isArray(data?.errors)) {
        const errors = data.errors as ApiErrorEntry[];
        const contactCurrencyError = errors.find((entry) =>
          [
            'CUSTOMER_CANNOT_CHANGE_CURRENCY',
            'VENDOR_CANNOT_CHANGE_CURRENCY',
          ].includes(entry.type as string),
        );
        if (contactCurrencyError) {
          AppToaster.show({
            message:
              contactCurrencyError.message || intl.get('something_went_wrong'),
            intent: Intent.DANGER,
          });
        }
        if (isReconciliationLockError(error)) {
          AppToaster.show({
            intent: Intent.DANGER,
            message: intl.get(
              'banking.reconciliation.error.BANK_RECONCILIATION_TRANSACTION_LOCKED',
            ),
          });
        }
        const lockedError = errors.find(
          (e) => e.type === 'TRANSACTIONS_DATE_LOCKED',
        );
        if (lockedError) {
          setGlobalErrors({
            transactionsLocked: { ...lockedError.payload },
          });
        }
        const insufficientStockError = errors.find(
          (e) => e.type === ERROR.INVENTORY_ITEM_INSUFFICIENT_STOCK,
        );
        if (insufficientStockError) {
          const shortage = insufficientStockError.payload?.items?.[0] as
            | InsufficientStockItem
            | undefined;
          const message = shortage
            ? intl.get(
                shortage.warehouseId
                  ? 'insufficient_stock_for_item_in_warehouse'
                  : 'insufficient_stock_for_item',
                {
                  itemName: shortage.itemName,
                  availableQuantity: shortage.availableQuantity,
                  requestedQuantity: shortage.requestedQuantity,
                },
              )
            : insufficientStockError.message ||
              intl.get('something_went_wrong');

          AppToaster.show({ message, intent: Intent.DANGER });
        }
        if (
          errors.find((e) => e.type === 'ORGANIZATION.SUBSCRIPTION.INACTIVE')
        ) {
          setGlobalErrors({ subscriptionInactive: true });
        }
        const billingError = errors.find(
          /**
           * Distinguish exhausted transaction allowances from paid-only bank connections.
           */
          (entry) =>
            entry.type ===
              'ORGANIZATION.SUBSCRIPTION.TRANSACTION_LIMIT_REACHED' ||
            entry.type === 'ORGANIZATION.SUBSCRIPTION.PAID_REQUIRED',
        );
        if (billingError) {
          void queryClient.invalidateQueries({
            queryKey: subscriptionKeys.list(),
            exact: true,
          });
          const { used, limit } = billingError.payload ?? {};
          AppToaster.show({
            message:
              billingError.type === 'ORGANIZATION.SUBSCRIPTION.PAID_REQUIRED'
                ? intl.get('billing.bank_connection_requires_subscription')
                : intl.get('billing.free_transaction_limit_warning', {
                    remaining: Math.max(0, limit - used),
                    limit,
                  }),
            intent: Intent.WARNING,
            timeout: 10000,
            // Keep the unsaved transaction open while the user reviews billing.
            action: {
              text: intl.get('billing'),
              href: '/preferences/billing',
              target: '_blank',
            },
          });
        }
        if (errors.find((e) => e.type === 'USER_INACTIVE')) {
          setGlobalErrors({ userInactive: true });
          setLogout();
        }
        const batchError = errors.find((e) =>
          [
            'BATCH_FEATURE_NOT_ENABLED',
            'BATCH_ALLOCATIONS_REQUIRED',
            'BATCH_NOT_FOUND',
            'BATCH_NUMBER_EXISTS',
            'BATCH_ITEM_NOT_FOUND',
            'BATCH_ITEM_NOT_INVENTORY',
            'BATCH_ITEM_MISMATCH',
            'BATCH_INSUFFICIENT_QUANTITY',
            'BATCH_HAS_ASSOCIATED_TRANSACTIONS',
            'BATCH_INVALID_EXPIRY_DATE',
            'BATCH_ALLOCATION_QUANTITY_MISMATCH',
            'BATCH_ALLOCATION_INVALID_QUANTITY',
            'BATCH_ALLOCATION_DUPLICATE',
          ].includes(e.type as string),
        );
        if (batchError) {
          const payload = batchError.payload ?? {};
          const indexes = payload.entryIndexes;
          const message = intl
            .get(`batch.error.${batchError.type}`, payload)
            .defaultMessage(
              batchError.message || intl.get('something_went_wrong'),
            );
          AppToaster.show({
            message:
              Array.isArray(indexes) && indexes.length > 0 ? (
                <>
                  {message}
                  <div>
                    {intl.get('batch.missing_lines', {
                      lines: indexes.join(', '),
                    })}
                  </div>
                </>
              ) : (
                message
              ),
            intent: Intent.DANGER,
          });
        }
      }
    },
    [queryClient, setGlobalErrors, setLogout, suppressServerErrorToast],
  );
}
