import {
  Button,
  Callout,
  Classes,
  Intent,
  SegmentedControl,
} from '@blueprintjs/core';
import { useState } from 'react';
import {
  formatGoPrice,
  getAnnualSavings,
  getSubscriptionStatusText,
  openBillingUrl,
  shouldOfferGoCheckout,
} from './_utils';
import { BillingCycleChange } from './BillingCycleChange';
import { useBillingPageBoot } from './BillingPageBoot';
import {
  BillingPortalLinks,
  GoBenefits,
  PlanDetails,
} from './BillingPlanDetails';
import styles from './BillingSubscription.module.scss';
import { useUpgradeToGoCheckout } from './useUpgradeToGoCheckout';
import type { SubscriptionDetails } from './_utils';
import type { SubscriptionPlanPrice } from './component/SubscriptionPlan';
import { AppToaster } from '@/components';
import { useCurrentOrganizationName } from '@/hooks/query/organization';
import { useCreateStripePortalSession } from '@/hooks/query/subscription';
import { useAlertActions } from '@/hooks/state';
import { useAbilityContext } from '@/hooks/utils/useAbilityContext';

/** Display the organization's access independently from the selected offer. */
function SubscriptionHeader({
  subscription,
  checkout,
  canManage,
}: {
  subscription?: SubscriptionDetails;
  checkout: boolean;
  canManage: boolean;
}) {
  const name = useCurrentOrganizationName() || 'your organization';

  if (checkout) {
    return (
      <div className={Classes.TEXT_MUTED}>
        You have read-only access.{' '}
        {canManage
          ? 'Subscribe to create and edit transactions.'
          : 'Ask an administrator to subscribe to enable editing.'}
      </div>
    );
  }

  return (
    <header className={styles.header}>
      <h2>Bigcapital {subscription?.planName}</h2>
      <p>Subscription for {name}</p>
    </header>
  );
}

interface GoPrices {
  monthly?: SubscriptionPlanPrice;
  annual?: SubscriptionPlanPrice;
}

/** Show the monthly equivalent and full recurring price for the selected cycle. */
function GoCheckoutCard({
  monthly,
  annual,
  canManage,
}: GoPrices & { canManage: boolean }) {
  const [cycle, setCycle] = useState('year');
  const price = cycle === 'year' ? (annual ?? monthly) : (monthly ?? annual);
  const { upgrade, isPending } = useUpgradeToGoCheckout(price);
  const savings = getAnnualSavings(monthly?.amount, annual);
  const annualLabel =
    savings && savings.percent > 0 ? `Annual −${savings.percent}%` : 'Annual';

  if (!price) return null;

  const isAnnual = price.interval === 'year';
  return (
    <>
      <section className={styles.offer} aria-label="Go plan">
        <div className={styles.offerPrice}>
          <strong>Bigcapital Go</strong>
          <div className={styles.price}>
            <strong>
              {isAnnual
                ? formatGoPrice(price.amount / 12)
                : price.amountFormatted}
            </strong>
            <span>/mo</span>
          </div>
          <span>
            {isAnnual
              ? `${price.amountFormatted} billed annually`
              : 'Billed monthly'}
          </span>
        </div>
        {monthly && annual && (
          <div className={styles.cycle}>
            <SegmentedControl
              inline
              aria-label="Billing cycle"
              value={price.interval}
              onValueChange={setCycle}
              disabled={isPending}
              options={[
                { label: 'Monthly', value: monthly.interval },
                { label: annualLabel, value: annual.interval },
              ]}
            />
            {savings && (
              <span className={styles.savings}>
                Save {savings.amount}{' '}
                {isAnnual ? 'a year' : 'with annual billing'}
              </span>
            )}
          </div>
        )}
      </section>
      <GoBenefits />
      <div className={styles.checkout}>
        <div className={styles.summary} aria-live="polite" aria-atomic="true">
          <strong>
            {price.amountFormatted} / {price.interval}
          </strong>
          <span>USD, before applicable taxes</span>
        </div>
        {canManage && (
          <Button
            fill
            size="large"
            intent={Intent.PRIMARY}
            onClick={upgrade}
            loading={isPending}
          >
            Subscribe to Go
          </Button>
        )}
      </div>
    </>
  );
}

/** Manage the current plan using the subscriber's own price, including legacy rates. */
function CurrentPlanCard({
  subscription,
  monthly,
  annual,
  openPortal,
  pending,
  canManage,
}: GoPrices & {
  subscription: SubscriptionDetails;
  openPortal: () => void;
  pending: boolean;
  canManage: boolean;
}) {
  const { openAlert } = useAlertActions();
  const isGo =
    subscription.planSlug?.startsWith('go-') || subscription.planSlug === 'go';
  const annualPlan = subscription.planPeriod === 'year';
  const pastDue = subscription.status === 'past_due';
  // Only provider-backed (Stripe) subscriptions can be changed/canceled from
  // this page. Other billing providers manage their own subscriptions.
  const canChange = canManage && subscription.stripeStatus === 'active';
  // `cancelAtPeriodEnd` is a DB boolean (0/1) at runtime, so coerce it to avoid
  // rendering the raw value in the JSX below.
  const ending = !!subscription.cancelAtPeriodEnd;
  const otherCycle = annualPlan ? monthly : annual;
  const sameCycle = annualPlan ? annual : monthly;
  const nextPrice = isGo ? otherCycle : (sameCycle ?? otherCycle);

  /** Ask for confirmation before restoring auto-renewal. */
  function resume() {
    openAlert('resume-main-subscription', {
      endsAt: subscription.endsAtFormatted,
      rate: `${subscription.planPriceFormatted} per ${subscription.planPeriod}`,
    });
  }

  return (
    <section className={styles.current}>
      <div className={styles.currentTerms}>
        <div className={styles.currentHeading}>
          <strong>{annualPlan ? 'Annual' : 'Monthly'} plan</strong>
          <span
            className={styles.status}
            data-tone={pastDue ? 'danger' : ending ? 'warning' : 'success'}
          >
            {pastDue
              ? 'Past due'
              : ending
                ? 'Ends soon'
                : subscription.statusFormatted}
          </span>
        </div>
        <div className={styles.price}>
          <strong>{subscription.planPriceFormatted}</strong>
          {subscription.planPeriod && <span>/ {subscription.planPeriod}</span>}
        </div>
        <div>{getSubscriptionStatusText(subscription)}</div>
        {ending && (
          <div>
            This organization becomes read-only at the end of the paid period.
          </div>
        )}
      </div>
      {canManage && subscription.stripeStatus && (
        <div className={styles.actions}>
          {canChange && !ending && nextPrice && (
            <BillingCycleChange
              key={nextPrice.slug}
              subscription={subscription}
              price={nextPrice}
              isGo={isGo}
            />
          )}
          <Button
            className={ending ? styles.link : styles.primary}
            minimal={ending}
            intent={Intent.PRIMARY}
            endIcon="arrow-top-right"
            onClick={openPortal}
            loading={pending}
          >
            {pastDue ? 'Update payment method' : 'Manage billing'}
          </Button>
          {canChange && ending && (
            <Button
              className={styles.primary}
              intent={Intent.PRIMARY}
              onClick={resume}
            >
              Resume subscription
            </Button>
          )}
        </div>
      )}
    </section>
  );
}

/**
 * Shows checkout for new Cloud organizations and billing actions for subscribers.
 */
export function Subscription() {
  const { mainSubscription, subscriptions, plans } = useBillingPageBoot();
  const { openAlert } = useAlertActions();
  const canManage = useAbilityContext().can('manage', 'all');
  const { mutateAsync: createPortalSession, isPending } =
    useCreateStripePortalSession();
  const goPlan = plans.find(
    /** Only offer the plan named on the checkout button. */
    (plan) => plan.slug === 'go',
  );
  const monthly = goPlan?.prices.find(
    /** Select the monthly price for the Go offer. */
    (price) => price.interval === 'month' && price.intervalCount === 1,
  );
  const annual = goPlan?.prices.find(
    /** Select the annual price independently of catalog order. */
    (price) => price.interval === 'year' && price.intervalCount === 1,
  );

  /** Launch the hosted portal for invoices and payment methods once its URL is ready. */
  async function openPortal() {
    if (isPending) return;
    try {
      const { url } = await createPortalSession();
      openBillingUrl(url);
    } catch {
      AppToaster.show({
        message: 'Unable to open the billing portal. Please try again.',
        intent: Intent.DANGER,
      });
    }
  }

  /** Confirm cancellation separately from other billing actions. */
  function cancel() {
    openAlert('cancel-main-subscription', {
      endsAt: mainSubscription?.endsAtFormatted,
    });
  }

  const checkout = shouldOfferGoCheckout(mainSubscription);
  const hasPortal = canManage && !!mainSubscription?.stripeStatus;
  const canCancel =
    hasPortal &&
    mainSubscription.stripeStatus === 'active' &&
    !mainSubscription.cancelAtPeriodEnd;

  if (!subscriptions || (checkout && !monthly && !annual && !hasPortal)) {
    return (
      <Callout intent={Intent.WARNING}>
        Billing information is unavailable. Please try again later.
      </Callout>
    );
  }

  return (
    <div className={styles.root}>
      <SubscriptionHeader
        subscription={mainSubscription}
        checkout={checkout}
        canManage={canManage}
      />
      {checkout ? (
        <GoCheckoutCard
          monthly={monthly}
          annual={annual}
          canManage={canManage}
        />
      ) : (
        mainSubscription && (
          <CurrentPlanCard
            subscription={mainSubscription}
            monthly={monthly}
            annual={annual}
            openPortal={openPortal}
            pending={isPending}
            canManage={canManage}
          />
        )
      )}
      {hasPortal && (
        <BillingPortalLinks onOpen={openPortal} pending={isPending} />
      )}
      <footer className={styles.footer}>
        <PlanDetails
          plan={
            checkout || mainSubscription?.planSlug?.startsWith('go')
              ? goPlan
              : undefined
          }
          label={checkout ? 'All features' : 'Plan details'}
        />
        {canCancel && (
          <button type="button" className={styles.link} onClick={cancel}>
            Cancel subscription
          </button>
        )}
      </footer>
    </div>
  );
}
