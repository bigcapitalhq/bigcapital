import { Intent, Alert } from '@blueprintjs/core';
import * as FF from 'fp-ts/function';
import React from 'react';
import intl from 'react-intl-universal';
import type { WithAlertActionsProps } from '@/containers/Alert/withAlertActions';
import { AppToaster } from '@/components';
import { withAlertActions } from '@/containers/Alert/withAlertActions';
import { withAlertStoreConnect } from '@/containers/Alert/withAlertStoreConnect';
import { useCancelMainSubscription } from '@/hooks/query/subscription';

/** Supply the current subscription terms for the confirmation prompt. */
interface CancelMainSubscriptionAlertProps extends WithAlertActionsProps {
  name: string;
  isOpen: boolean;
  payload?: { endsAt?: string };
}

/**
 * Confirms cancellation at the end of the current paid period.
 */
function CancelMainSubscriptionAlertInner({
  name,

  // #withAlertStoreConnect
  isOpen,
  payload,

  // #withAlertActions
  closeAlert,
}: CancelMainSubscriptionAlertProps): React.ReactElement {
  const titleId = React.useId();
  const { mutateAsync: cancelSubscription, isPending: isLoading } =
    useCancelMainSubscription();

  /**
   * Handle cancel without changing the current subscription.
   */
  const handleCancel = () => {
    closeAlert(name);
  };

  /**
   * Handle confirmation and keep the dialog open if the request fails.
   */
  async function handleConfirm() {
    try {
      await cancelSubscription();
      AppToaster.show({
        message: intl.get('billing.cancel.success'),
        intent: Intent.SUCCESS,
      });
      closeAlert(name);
    } catch {
      // The SDK may reject with a network error instead of a structured provider response.
      AppToaster.show({
        message: intl.get('billing.cancel.error'),
        intent: Intent.DANGER,
      });
    }
  }

  return (
    <Alert
      aria-labelledby={titleId}
      aria-describedby={`${titleId}-description`}
      cancelButtonText={intl.get('billing.cancel.keep')}
      confirmButtonText={intl.get('billing.cancel_subscription')}
      intent={Intent.DANGER}
      isOpen={isOpen}
      onCancel={handleCancel}
      onConfirm={handleConfirm}
      loading={isLoading}
    >
      <p>
        <strong id={titleId}>{intl.get('billing.cancel.title')}</strong>
      </p>
      <p id={`${titleId}-description`}>
        {intl.get('billing.cancel.description', {
          when: payload?.endsAt ? 'date' : 'period_end',
          date: payload?.endsAt ?? '',
        })}
      </p>
    </Alert>
  );
}

export const CancelMainSubscriptionAlert = FF.pipe(
  CancelMainSubscriptionAlertInner,
  withAlertActions,
  withAlertStoreConnect(),
);
