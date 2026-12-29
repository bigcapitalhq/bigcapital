import { Intent, Alert } from '@blueprintjs/core';
import * as FF from 'fp-ts/function';
import React from 'react';
import intl from 'react-intl-universal';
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
  const titleId = React.useId();
  const { mutateAsync: resumeSubscription, isPending: isLoading } =
    useResumeMainSubscription();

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
      await resumeSubscription();
      AppToaster.show({
        message: intl.get('billing.resume.success'),
        intent: Intent.SUCCESS,
      });
      closeAlert(name);
    } catch {
      // The SDK may reject with a network error instead of a structured provider response.
      AppToaster.show({
        message: intl.get('billing.resume.error'),
        intent: Intent.DANGER,
      });
    }
  }

  return (
    <Alert
      aria-labelledby={titleId}
      aria-describedby={`${titleId}-description`}
      cancelButtonText={intl.get('billing.back')}
      confirmButtonText={intl.get('billing.resume_subscription')}
      intent={Intent.PRIMARY}
      isOpen={isOpen}
      onCancel={handleCancel}
      onConfirm={handleConfirm}
      loading={isLoading}
    >
      <p>
        <strong id={titleId}>{intl.get('billing.resume.title')}</strong>
      </p>
      <p id={`${titleId}-description`}>
        {intl.get('billing.resume.description', {
          when: payload?.endsAt ? 'date' : 'period_end',
          date: payload?.endsAt ?? '',
          pricing: payload?.rate ? 'known' : 'unknown',
          rate: payload?.rate ?? '',
        })}
      </p>
    </Alert>
  );
}

export const ResumeMainSubscriptionAlert = FF.pipe(
  ResumeMainSubscriptionAlertInner,
  withAlertActions,
  withAlertStoreConnect(),
);
