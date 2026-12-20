import {
  Button,
  Dialog,
  DialogBody,
  DialogFooter,
  Icon,
  Intent,
} from '@blueprintjs/core';
import { useState } from 'react';
import { getAnnualSavings } from './_utils';
import styles from './BillingSubscription.module.scss';
import type { SubscriptionDetails } from './_utils';
import type { SubscriptionPlanPrice } from './component/SubscriptionPlan';
import { AppToaster } from '@/components';
import { useChangeSubscriptionPlan } from '@/hooks/query/subscription';

/** Review the recurring price before changing an existing Stripe subscription. */
export function BillingCycleChange({
  subscription,
  price,
  isGo,
}: {
  subscription: SubscriptionDetails;
  price: SubscriptionPlanPrice;
  isGo: boolean;
}) {
  const [reviewing, setReviewing] = useState(false);
  const { mutateAsync: changePlan, isPending } = useChangeSubscriptionPlan();
  const annual = price.interval === 'year';
  const label = isGo
    ? `Switch to ${annual ? 'annual' : 'monthly'}`
    : 'Switch to Go';
  const savings =
    annual && isGo && subscription.planPriceCurrency === 'USD'
      ? getAnnualSavings(Number(subscription.planPrice), price)
      : undefined;

  /** Let the subscriber review the price before submitting. */
  function review() {
    setReviewing(true);
  }

  /** Dismiss the confirmation while no request is in progress. */
  function close() {
    if (!isPending) setReviewing(false);
  }

  /** Change the Stripe price in place so the customer retains one subscription. */
  async function confirm() {
    if (isPending) return;
    try {
      await changePlan({ planSlug: price.slug });
      setReviewing(false);
      AppToaster.show({
        message: 'The subscription has been updated.',
        intent: Intent.SUCCESS,
      });
    } catch {
      AppToaster.show({
        message: 'Unable to change the plan. Please try again.',
        intent: Intent.DANGER,
      });
    }
  }

  return (
    <>
      <button type="button" className={styles.link} onClick={review}>
        {label}
        {savings && ` · Save ${savings.amount}`}{' '}
        <Icon icon="arrow-right" size={14} />
      </button>
      <Dialog
        title={isGo ? 'Change billing cycle?' : 'Switch to Bigcapital Go?'}
        isOpen={reviewing}
        onClose={close}
        className={styles.dialog}
      >
        <DialogBody>
          <dl className={styles.review}>
            <div>
              <dt>Current price</dt>
              <dd>
                {subscription.planPriceFormatted} / {subscription.planPeriod}
              </dd>
            </div>
            <div>
              <dt>New recurring price</dt>
              <dd>
                {price.amountFormatted} / {price.interval}
              </dd>
            </div>
          </dl>
          {savings && (
            <p>
              Annual billing saves {savings.amount} per year at your current
              monthly rate.
            </p>
          )}
          <p>
            Stripe prorates the change based on the time left in your billing
            period. Your next charge and renewal date may change.
          </p>
        </DialogBody>
        <DialogFooter
          actions={
            <>
              <Button disabled={isPending} onClick={close}>
                Back
              </Button>
              <Button
                intent={Intent.PRIMARY}
                loading={isPending}
                onClick={confirm}
              >
                {label}
              </Button>
            </>
          }
        />
      </Dialog>
    </>
  );
}
