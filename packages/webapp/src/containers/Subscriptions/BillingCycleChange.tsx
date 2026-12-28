import { Button, DialogBody, DialogFooter, Intent } from '@blueprintjs/core';
import { ArrowRightIcon } from '@blueprintjs/icons/next';
import { useState } from 'react';
import intl from 'react-intl-universal';
import {
  formatGoPrice,
  formatRecurringPrice,
  formatSubscriptionPrice,
  getAnnualSavings,
} from './_utils';
import { BillingDialog } from './BillingDialog';
import styles from './BillingSubscription.module.scss';
import type { SubscriptionDetails } from './_utils';
import type { SubscriptionPlanPrice } from './component/SubscriptionPlan';
import { AppToaster } from '@/components';
import { useChangeSubscriptionPlan } from '@/hooks/query/subscription';

/**
 * Review the recurring price before changing an existing Stripe subscription.
 */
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
    ? annual
      ? intl.get('billing.change.switch_annual')
      : intl.get('billing.change.switch_monthly')
    : intl.get('billing.change.switch_go');
  const savings =
    annual && isGo && subscription.planPriceCurrency === 'USD'
      ? getAnnualSavings(Number(subscription.planPrice), price)
      : undefined;

  /**
   * Let the subscriber review the price before submitting.
   */
  function review() {
    setReviewing(true);
  }

  /**
   * Dismiss the confirmation while no request is in progress.
   */
  function close() {
    if (!isPending) setReviewing(false);
  }

  /**
   * Change the Stripe price in place so the customer retains one subscription.
   */
  async function confirm() {
    if (isPending) return;
    try {
      await changePlan({ planSlug: price.slug });
      setReviewing(false);
      AppToaster.show({
        message: intl.get('billing.change.success'),
        intent: Intent.SUCCESS,
      });
    } catch {
      AppToaster.show({
        message: intl.get('billing.change.error'),
        intent: Intent.DANGER,
      });
    }
  }

  return (
    <>
      <button type="button" className={styles.link} onClick={review}>
        {savings
          ? intl.get('billing.change.switch_annual_savings', {
              amount: savings.amount,
            })
          : label}{' '}
        <ArrowRightIcon size={14} />
      </button>
      <BillingDialog
        title={
          isGo
            ? intl.get('billing.change.cycle_title')
            : intl.get('billing.change.go_title')
        }
        isOpen={reviewing}
        onClose={close}
        className={styles.dialog}
      >
        <DialogBody>
          <dl className={styles.review}>
            <div>
              <dt>{intl.get('billing.change.current_price')}</dt>
              <dd>
                {formatRecurringPrice(
                  formatSubscriptionPrice(subscription),
                  subscription.planPeriod,
                )}
              </dd>
            </div>
            <div>
              <dt>{intl.get('billing.change.new_price')}</dt>
              <dd>
                {formatRecurringPrice(
                  formatGoPrice(price.amount),
                  price.interval,
                )}
              </dd>
            </div>
          </dl>
          {savings && (
            <p>
              {intl.get('billing.change.savings', { amount: savings.amount })}
            </p>
          )}
          <p>{intl.get('billing.change.proration')}</p>
        </DialogBody>
        <DialogFooter
          actions={
            <>
              <Button disabled={isPending} onClick={close}>
                {intl.get('billing.back')}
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
      </BillingDialog>
    </>
  );
}
