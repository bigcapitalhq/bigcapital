import {
  Button,
  Callout,
  Classes,
  Intent,
  ProgressBar,
  SegmentedControl,
} from '@blueprintjs/core';
import { ArrowUpRightIcon } from '@blueprintjs/icons/next';
import { useState } from 'react';
import intl from 'react-intl-universal';
import {
  formatGoPrice,
  formatRecurringPrice,
  formatSubscriptionEndDate,
  formatSubscriptionPrice,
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
import { useInteractionView } from '@/hooks/useTrackInteraction';
import { useAbilityContext } from '@/hooks/utils/useAbilityContext';

/**
 * Display the organization's access independently from the selected offer.
 */
function SubscriptionHeader({
  checkout,
  canManage,
}: {
  checkout: boolean;
  canManage: boolean;
}) {
  const name = useCurrentOrganizationName();
  const { mainSubscription: subscription, freeTransactions } =
    useBillingPageBoot();

  if (checkout && freeTransactions) {
    const { used, limit } = freeTransactions;
    const remaining = Math.max(0, limit - used);
    const usageLabel = intl.get(
      'billing.free_transaction_usage',
      freeTransactions,
    );
    const remainingLabel = intl.get('billing.free_transaction_remaining', {
      remaining,
    });

    return (
      <header className={styles.usage}>
        <div className={styles.usageCounts}>
          <strong>{usageLabel}</strong>
          <span>{remainingLabel}</span>
        </div>
        <ProgressBar
          aria-label={intl.get('billing.free_transactions')}
          aria-valuetext={`${usageLabel}, ${remainingLabel}`}
          value={limit > 0 ? used / limit : 0}
          intent={remaining === 0 ? Intent.WARNING : Intent.PRIMARY}
          animate={false}
          stripes={false}
        />
        <div className={Classes.TEXT_MUTED}>
          {intl.get('billing.free_transaction_terms')}{' '}
          {canManage
            ? intl.get('billing.free_transaction_admin')
            : intl.get('billing.free_transaction_member')}
        </div>
      </header>
    );
  }

  if (checkout) {
    return (
      <div className={Classes.TEXT_MUTED}>
        {canManage
          ? intl.get('billing.read_only_admin')
          : intl.get('billing.read_only_member')}
      </div>
    );
  }

  return (
    <header className={styles.header}>
      <h2>{intl.get('billing.plan_name', { plan: subscription?.planName })}</h2>
      <p>
        {name
          ? intl.get('billing.subscription_for', { name })
          : intl.get('billing.organization_subscription')}
      </p>
    </header>
  );
}

interface GoPrices {
  monthly?: SubscriptionPlanPrice;
  annual?: SubscriptionPlanPrice;
}

/**
 * Show the monthly equivalent and full recurring price for the selected cycle.
 */
function GoCheckoutCard({
  monthly,
  annual,
  canManage,
}: GoPrices & { canManage: boolean }) {
  const [cycle, setCycle] = useState('year');
  const price = cycle === 'year' ? (annual ?? monthly) : (monthly ?? annual);
  const { upgrade, isPending } = useUpgradeToGoCheckout(price);
  useInteractionView(
    'Upgrade prompt viewed',
    !!price && canManage,
    'go-checkout',
  );
  const savings = getAnnualSavings(monthly?.amount, annual);

  if (!price) return null;

  const isAnnual = price.interval === 'year';
  const amount = formatGoPrice(price.amount);
  const annualLabel =
    savings && savings.percent > 0
      ? intl.get('billing.annual_discount', { discount: savings.percent / 100 })
      : intl.get('billing.annual');
  return (
    <>
      <section
        className={styles.offer}
        aria-label={intl.get('billing.go_plan')}
      >
        <div className={styles.offerPrice}>
          <strong>{intl.get('billing.go_name')}</strong>
          <div className={styles.price}>
            <strong>
              {isAnnual ? formatGoPrice(price.amount / 12) : amount}
            </strong>
            <span>{intl.get('billing.per_month_short')}</span>
          </div>
          <span>
            {isAnnual
              ? intl.get('billing.billed_annually', { amount })
              : intl.get('billing.billed_monthly')}
          </span>
        </div>
        {monthly && annual && (
          <div className={styles.cycle}>
            <SegmentedControl
              inline
              aria-label={intl.get('billing.cycle')}
              value={price.interval}
              onValueChange={setCycle}
              disabled={isPending}
              options={[
                { label: intl.get('billing.monthly'), value: monthly.interval },
                { label: annualLabel, value: annual.interval },
              ]}
            />
            {savings && (
              <span className={styles.savings}>
                {isAnnual
                  ? intl.get('billing.annual_savings', {
                      amount: savings.amount,
                    })
                  : intl.get('billing.annual_offer', {
                      amount: savings.amount,
                    })}
              </span>
            )}
          </div>
        )}
      </section>
      <GoBenefits />
      <div className={styles.checkout}>
        <div className={styles.summary} aria-live="polite" aria-atomic="true">
          <strong>{formatRecurringPrice(amount, price.interval)}</strong>
          <span>{intl.get('billing.before_tax')}</span>
        </div>
        {canManage && (
          <Button
            fill
            size="large"
            intent={Intent.PRIMARY}
            onClick={upgrade}
            loading={isPending}
          >
            {intl.get('billing.subscribe_go')}
          </Button>
        )}
      </div>
    </>
  );
}

/**
 * Manage the current plan using the subscriber's own price, including legacy rates.
 */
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
  const amount = formatSubscriptionPrice(subscription);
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

  /**
   * Ask for confirmation before restoring auto-renewal.
   */
  function resume() {
    openAlert('resume-main-subscription', {
      endsAt: formatSubscriptionEndDate(subscription),
      rate: annualPlan
        ? intl.get('billing.annual_rate', { amount })
        : intl.get('billing.monthly_rate', { amount }),
    });
  }

  return (
    <section className={styles.current}>
      <div className={styles.currentTerms}>
        <div className={styles.currentHeading}>
          <strong>
            {annualPlan
              ? intl.get('billing.annual_plan')
              : intl.get('billing.monthly_plan')}
          </strong>
          <span
            className={styles.status}
            data-tone={pastDue ? 'danger' : ending ? 'warning' : 'success'}
          >
            {ending && !pastDue
              ? intl.get('billing.ends_soon')
              : intl.get(`billing.status.${subscription.status}`)}
          </span>
        </div>
        <div className={styles.price}>
          <strong>{amount}</strong>
          {subscription.planPeriod && (
            <span>
              {annualPlan
                ? intl.get('billing.per_year')
                : intl.get('billing.per_month')}
            </span>
          )}
        </div>
        <div>{getSubscriptionStatusText(subscription)}</div>
        {ending && <div>{intl.get('billing.read_only_after_expiry')}</div>}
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
            endIcon={<ArrowUpRightIcon />}
            onClick={openPortal}
            loading={pending}
          >
            {pastDue
              ? intl.get('billing.update_payment')
              : intl.get('billing.manage')}
          </Button>
          {canChange && ending && (
            <Button
              className={styles.primary}
              intent={Intent.PRIMARY}
              onClick={resume}
            >
              {intl.get('billing.resume_subscription')}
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
  const { mainSubscription, subscriptions, plans, freeTransactions } =
    useBillingPageBoot();
  const { openAlert } = useAlertActions();
  const canManage = useAbilityContext().can('manage', 'all');
  const { mutateAsync: createPortalSession, isPending } =
    useCreateStripePortalSession();
  const goPlan = plans.find(
    /**
     * Only offer the plan named on the checkout button.
     */
    (plan) => plan.slug === 'go',
  );
  const monthly = goPlan?.prices.find(
    /**
     * Select the monthly price for the Go offer.
     */
    (price) => price.interval === 'month' && price.intervalCount === 1,
  );
  const annual = goPlan?.prices.find(
    /**
     * Select the annual price independently of catalog order.
     */
    (price) => price.interval === 'year' && price.intervalCount === 1,
  );

  /**
   * Launch the hosted portal for invoices and payment methods once its URL is ready.
   */
  async function openPortal() {
    if (isPending) return;
    try {
      const { url } = await createPortalSession();
      openBillingUrl(url);
    } catch {
      AppToaster.show({
        message: intl.get('billing.portal_error'),
        intent: Intent.DANGER,
      });
    }
  }

  /**
   * Confirm cancellation separately from other billing actions.
   */
  function cancel() {
    openAlert('cancel-main-subscription', {
      endsAt: mainSubscription && formatSubscriptionEndDate(mainSubscription),
    });
  }

  const checkout = shouldOfferGoCheckout(mainSubscription);
  const hasPortal = canManage && !!mainSubscription?.stripeStatus;
  const canCancel =
    hasPortal &&
    mainSubscription.stripeStatus === 'active' &&
    !mainSubscription.cancelAtPeriodEnd;

  const header = (
    <SubscriptionHeader checkout={checkout} canManage={canManage} />
  );

  if (!subscriptions || (checkout && !monthly && !annual && !hasPortal)) {
    return (
      <div className={styles.root}>
        {freeTransactions && header}
        <Callout intent={Intent.WARNING}>
          {intl.get('billing.unavailable')}
        </Callout>
      </div>
    );
  }

  return (
    <div className={styles.root}>
      {header}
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
          label={
            checkout
              ? intl.get('billing.all_features')
              : intl.get('billing.plan_details')
          }
        />
        {canCancel && (
          <button type="button" className={styles.link} onClick={cancel}>
            {intl.get('billing.cancel_subscription')}
          </button>
        )}
      </footer>
    </div>
  );
}
