import { Intent, Alert } from '@blueprintjs/core';
import * as FF from 'fp-ts/function';
import React from 'react';
import type { WithAlertActionsProps } from '@/containers/Alert/withAlertActions';
import { AppToaster } from '@/components';
import { withAlertActions } from '@/containers/Alert/withAlertActions';
import { withAlertStoreConnect } from '@/containers/Alert/withAlertStoreConnect';
import { useResumeMainSubscription } from '@/hooks/query/subscription';

/** Supply the current subscription terms for the confirmation prompt. */
interface ResumeMainSubscriptionAlertProps extends WithAlertActionsProps {
  name: string;
  isOpen: boolean;
  payload?: { endsAt?: string; rate?: string };
}

/**
 * Confirms the renewal terms before resuming a subscription.
 */
function ResumeMainSubscriptionAlertInner({
  name,

  // #withAlertStoreConnect
  isOpen,
  payload,

  // #withAlertActions
  closeAlert,
}: ResumeMainSubscriptionAlertProps): React.ReactElement {
  const { mutateAsync: resumeSubscription, isPending: isLoading } =
    useResumeMainSubscription();

  /** Handle cancel without changing the current subscription. */
  const handleCancel = () => {
    closeAlert(name);
  };

  /** Handle confirmation and keep the dialog open if the request fails. */
  async function handleConfirm() {
    try {
      await resumeSubscription();
      AppToaster.show({
        message: 'The subscription has been resumed.',
        intent: Intent.SUCCESS,
      });
      closeAlert(name);
    } catch {
      // The SDK may reject with a network error instead of a structured provider response.
      AppToaster.show({
        message: 'Unable to resume the subscription. Please try again.',
        intent: Intent.DANGER,
      });
    }
  }

  return (
    <Alert
      cancelButtonText="Back"
      confirmButtonText="Resume subscription"
      intent={Intent.PRIMARY}
      isOpen={isOpen}
      onCancel={handleCancel}
      onConfirm={handleConfirm}
      loading={isLoading}
    >
      <p>
        <strong>Resume your subscription?</strong>
      </p>
      <p>
        Your plan will renew{' '}
        {payload?.endsAt
          ? 'on ' + payload.endsAt
          : 'at the end of this billing period'}
        {payload?.rate && ' at ' + payload.rate}, before applicable taxes.
      </p>
    </Alert>
  );
}

export const ResumeMainSubscriptionAlert = FF.pipe(
  ResumeMainSubscriptionAlertInner,
  withAlertActions,
  withAlertStoreConnect(),
);
