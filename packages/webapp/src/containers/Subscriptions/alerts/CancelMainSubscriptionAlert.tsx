import { Intent, Alert } from '@blueprintjs/core';
import * as FF from 'fp-ts/function';
import React from 'react';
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
  const { mutateAsync: cancelSubscription, isPending: isLoading } =
    useCancelMainSubscription();

  /** Handle cancel without changing the current subscription. */
  const handleCancel = () => {
    closeAlert(name);
  };

  /** Handle confirmation and keep the dialog open if the request fails. */
  async function handleConfirm() {
    try {
      await cancelSubscription();
      AppToaster.show({
        message: 'The subscription will end after the current billing period.',
        intent: Intent.SUCCESS,
      });
      closeAlert(name);
    } catch {
      // The SDK may reject with a network error instead of a structured provider response.
      AppToaster.show({
        message: 'Unable to cancel the subscription. Please try again.',
        intent: Intent.DANGER,
      });
    }
  }

  return (
    <Alert
      cancelButtonText="Keep subscription"
      confirmButtonText="Cancel subscription"
      intent={Intent.DANGER}
      isOpen={isOpen}
      onCancel={handleCancel}
      onConfirm={handleConfirm}
      loading={isLoading}
    >
      <p>
        <strong>Cancel your subscription?</strong>
      </p>
      <p>
        You can keep editing until{' '}
        {payload?.endsAt || 'the end of this billing period'}. After that, this
        organization becomes read-only. You can resume before the subscription
        ends.
      </p>
    </Alert>
  );
}

export const CancelMainSubscriptionAlert = FF.pipe(
  CancelMainSubscriptionAlertInner,
  withAlertActions,
  withAlertStoreConnect(),
);
