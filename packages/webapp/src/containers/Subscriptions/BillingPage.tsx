import { keepPreviousData } from '@tanstack/react-query';
import * as FF from 'fp-ts/function';
import { useEffect } from 'react';
import { Redirect } from 'react-router-dom';
import { withAlertActions } from '../Alert/withAlertActions';
import { withDashboardActions } from '../Dashboard/withDashboardActions';
import { BillingPageBoot } from './BillingPageBoot';
import { BillingPageContent } from './BillingPageContent';
import type { WithAlertActionsProps } from '../Alert/withAlertActions';
import type { WithDashboardActionsProps } from '../Dashboard/withDashboardActions';
import { ContentLoading } from '@/components/Loading';
import { useDashboardMeta } from '@/hooks/query';

interface BillingPageRootProps
  extends WithDashboardActionsProps,
    WithAlertActionsProps {}

function BillingPageRoot({
  // #withAlertActions
  openAlert: _openAlert,

  // #withDashboardActions
  changePreferencesPageTitle,
}: BillingPageRootProps) {
  const { data: dashboardMeta, isLoading } = useDashboardMeta({
    placeholderData: keepPreviousData,
  });

  useEffect(() => {
    changePreferencesPageTitle('Billing');
  }, [changePreferencesPageTitle]);

  if (isLoading) {
    return <ContentLoading size="page" />;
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
