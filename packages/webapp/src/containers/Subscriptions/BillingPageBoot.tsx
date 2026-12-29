import React, { createContext } from 'react';
import type {
  SubscriptionPlansResponse,
  SubscriptionsListResponse,
} from '@bigcapital/sdk-ts';
import {
  useGetSubscriptionPlans,
  useGetSubscriptions,
} from '@/hooks/query/subscription';

type Subscription = SubscriptionsListResponse['subscriptions'][number];
type PlanGroup = SubscriptionPlansResponse['plans'][number];

interface BillingBootContextValues {
  isSubscriptionsLoading: boolean;
  isPlansLoading: boolean;
  isLoading: boolean;
  subscriptions?: Subscription[];
  freeTransactions?: SubscriptionsListResponse['freeTransactions'];
  plans: PlanGroup[];
  mainSubscription?: Subscription;
}

const BillingBoot = createContext<BillingBootContextValues>(
  {} as BillingBootContextValues,
);

interface BillingPageBootProps {
  children: React.ReactNode;
}

/**
 * Refreshes usage on each billing visit and the subscription on return from Stripe.
 */
export function BillingPageBoot({ children }: BillingPageBootProps) {
  const subscriptionsQuery = useGetSubscriptions({
    refetchOnMount: 'always',
    refetchOnWindowFocus: 'always',
  });
  const plansQuery = useGetSubscriptionPlans();

  const subscriptions = subscriptionsQuery.data?.subscriptions;
  const mainSubscription = subscriptions?.find(
    /**
     * Select the organization's main billing record.
     */
    (s) => s.slug === 'main',
  );

  const isSubscriptionsLoading = subscriptionsQuery.isLoading;
  const isPlansLoading = plansQuery.isLoading;
  const isLoading = isSubscriptionsLoading || isPlansLoading;

  const value = {
    isSubscriptionsLoading,
    isPlansLoading,
    isLoading,
    subscriptions,
    freeTransactions: subscriptionsQuery.data?.freeTransactions,
    plans: plansQuery.data?.plans || [],
    mainSubscription,
  };
  return <BillingBoot.Provider value={value}>{children}</BillingBoot.Provider>;
}

/**
 * Returns the subscription and catalog for the current billing page.
 */
export const useBillingPageBoot = () => React.useContext(BillingBoot);
