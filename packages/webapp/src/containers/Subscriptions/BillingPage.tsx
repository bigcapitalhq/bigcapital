import { Spinner } from '@blueprintjs/core';
import { keepPreviousData } from '@tanstack/react-query';
import * as FF from 'fp-ts/function';
import { useEffect } from 'react';
import intl from 'react-intl-universal';
import { Redirect } from 'react-router-dom';
import { withAlertActions } from '../Alert/withAlertActions';
import { withDashboardActions } from '../Dashboard/withDashboardActions';
import { BillingPageBoot } from './BillingPageBoot';
import { BillingPageContent } from './BillingPageContent';
import type { WithAlertActionsProps } from '../Alert/withAlertActions';
import type { WithDashboardActionsProps } from '../Dashboard/withDashboardActions';
import { useDashboardMeta } from '@/hooks/query';

interface BillingPageRootProps
  extends WithDashboardActionsProps,
    WithAlertActionsProps {}

/**
 * Show the Cloud billing preferences with the localized page title.
 */
function BillingPageRoot({
  // #withAlertActions
  openAlert: _openAlert,

  // #withDashboardActions
  changePreferencesPageTitle,
}: BillingPageRootProps) {
  const { data: dashboardMeta, isLoading } = useDashboardMeta({
    placeholderData: keepPreviousData,
  });

  const title = intl.get('billing');
  useEffect(
    /**
     * Keep the preferences heading in sync with the active language.
     */
    () => {
      changePreferencesPageTitle(title);
    },
    [changePreferencesPageTitle, title],
  );

  if (isLoading) {
    return (
      <Spinner size={30} aria-label={intl.get('billing.checkout.loading')} />
    );
  }

  // Billing is only available on Bigcapital Cloud. Self-hosted installations
  // are free and never require a subscription.
  if (!dashboardMeta?.isBigcapitalCloud) {
    return <Redirect to={{ pathname: '/' }} />;
  }

  return (
    <BillingPageBoot>
      <BillingPageContent />
    </BillingPageBoot>
  );
}

export const BillingPage = FF.pipe(
  BillingPageRoot,
  withDashboardActions,
  withAlertActions,
);
