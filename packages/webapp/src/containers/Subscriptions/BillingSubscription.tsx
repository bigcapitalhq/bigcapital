import {
  Button,
  Callout,
  Card,
  Classes,
  Intent,
  Text,
} from '@blueprintjs/core';
import clsx from 'classnames';
import { includes } from 'lodash';
import {
  getSubscriptionStatusText,
  openPendingTab,
  redirectPendingTab,
} from './_utils';
import { useBillingPageBoot } from './BillingPageBoot';
import styles from './BillingSubscription.module.scss';
import { useUpgradeToGoCheckout } from './useUpgradeToGoCheckout';
import type { SubscriptionsListResponse } from '@bigcapital/sdk-ts';
import { AppToaster, Can, Group, Stack } from '@/components';
import { NS } from '@/constants/classes';
import { useCreateStripePortalSession } from '@/hooks/query/subscription';
import { useAlertActions } from '@/hooks/state';

type MainSubscription = SubscriptionsListResponse['subscriptions'][number];

/**
 * Shows checkout for new Cloud organizations and billing actions for subscribers.
 */
export function Subscription() {
  const { mainSubscription, subscriptions } = useBillingPageBoot();
  const { openAlert } = useAlertActions();
  const { mutateAsync: createPortalSession, isPending: isPortalPending } =
    useCreateStripePortalSession();
  const {
    upgrade: upgradeToGo,
    isPending: isUpgradeToGoPending,
    monthlyPrice,
  } = useUpgradeToGoCheckout();

  if (!mainSubscription) {
    if (!subscriptions || !monthlyPrice) {
      return (
        <Callout intent={Intent.WARNING}>
          Billing information is unavailable. Please try again later.
        </Callout>
      );
    }
    return (
      <Card>
        <Stack align="flex-start" spacing={14}>
          <Text>
            Your organization has read-only access. An administrator can
            subscribe to Go to enable changes.
          </Text>
          <Can I="manage" a="all">
            <Group spacing={12} align="center">
              <Button
                intent={Intent.PRIMARY}
                onClick={upgradeToGo}
                loading={isUpgradeToGoPending}
              >
                Subscribe to Go
              </Button>
              <Text className={Classes.TEXT_MUTED}>
                {monthlyPrice.amountFormatted} / month
              </Text>
            </Group>
          </Can>
        </Stack>
      </Card>
    );
  }

  const handleCancelSubBtnClick = () => {
    openAlert('cancel-main-subscription');
  };
  const handleResumeSubBtnClick = () => {
    openAlert('resume-main-subscription');
  };
  const handleUpdatePaymentMethod = () => {
    const billingTab = openPendingTab();

    createPortalSession()
      .then(({ url }) => {
        redirectPendingTab(billingTab, url);
      })
      .catch(() => {
        billingTab?.close();
        AppToaster.show({
          message: 'Unable to open the billing portal. Please try again.',
          intent: Intent.DANGER,
        });
      });
  };
  // Only provider-backed (Stripe) subscriptions can be changed/canceled from
  // this page. Other billing providers manage their own subscriptions.
  const isActive = !!mainSubscription.active && !!mainSubscription.stripeStatus;
  // `cancelAtPeriodEnd` is a DB boolean (0/1) at runtime, so coerce it to avoid
  // rendering the raw value in the JSX below.
  const isCancelScheduled = !!mainSubscription.cancelAtPeriodEnd;
  const hasStripeAccount = !!mainSubscription.stripeStatus;
  const isActiveGo = isActive && !!mainSubscription.planSlug?.startsWith('go');
  const showUpgradeToGo = !!monthlyPrice && !isActiveGo;

  return (
    <Card className={styles.root}>
      <Stack spacing={6}>
        <h1 className={styles.title}>{mainSubscription.planName}</h1>

        <Group
          spacing={0}
          className={clsx(styles.period, {
            [Classes.INTENT_DANGER]: includes(
              ['inactive', 'past_due'],
              mainSubscription.status,
            ),
            [Classes.INTENT_SUCCESS]: includes(
              ['active', 'canceled'],
              mainSubscription.status,
            ),
          })}
        >
          <Text className={styles.periodStatus}>
            {mainSubscription.statusFormatted}
          </Text>

          <SubscriptionStatusText subscription={mainSubscription} />
        </Group>
      </Stack>

      <Text className={clsx(styles.description, `${NS}-text-muted`)}>
        Control your business bookkeeping with automated accounting, to run
        intelligent reports for faster decision-making.
      </Text>

      {(hasStripeAccount || showUpgradeToGo) && (
        <Can I="manage" a="all">
          <Stack align="flex-start" spacing={8} className={styles.actions}>
            {hasStripeAccount && (
              <>
                {isActive && isCancelScheduled && (
                  <Button
                    minimal
                    small
                    intent={Intent.PRIMARY}
                    onClick={handleResumeSubBtnClick}
                  >
                    Resume subscription
                  </Button>
                )}

                {isActive && !isCancelScheduled && (
                  <Button
                    minimal
                    small
                    intent={Intent.PRIMARY}
                    onClick={handleCancelSubBtnClick}
                  >
                    Cancel subscription
                  </Button>
                )}
              </>
            )}

            {showUpgradeToGo && (
              <Button
                minimal
                small
                intent={Intent.PRIMARY}
                onClick={upgradeToGo}
                loading={isUpgradeToGoPending}
              >
                Upgrade to Go for {monthlyPrice.amountFormatted} per month
              </Button>
            )}

            {hasStripeAccount && (
              <Button
                minimal
                small
                intent={Intent.PRIMARY}
                onClick={handleUpdatePaymentMethod}
                loading={isPortalPending}
              >
                Manage billing
              </Button>
            )}
          </Stack>
        </Can>
      )}

      <Group position={'apart'} style={{ marginTop: 'auto' }}>
        <Group spacing={4}>
          <Text className={styles.priceAmount}>
            {mainSubscription.planPriceFormatted}
          </Text>

          {mainSubscription.planPeriod && (
            <Text className={styles.pricePeriod}>
              / {mainSubscription.planPeriod === 'month' ? 'month' : 'year'}
            </Text>
          )}
        </Group>
      </Group>
    </Card>
  );
}

function SubscriptionStatusText({
  subscription,
}: {
  subscription: MainSubscription;
}) {
  const text = getSubscriptionStatusText(subscription);

  if (!text) return null;

  return <Text className={styles.periodText}>{text}</Text>;
}
