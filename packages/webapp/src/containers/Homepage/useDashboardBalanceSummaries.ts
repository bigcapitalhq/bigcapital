import {
  DASHBOARD_ROUTES,
  fetchDashboardPayables,
  fetchDashboardReceivables,
} from '@bigcapital/sdk-ts';
import { useQuery } from '@tanstack/react-query';
import { AbilitySubject, ReportsAction } from '@/constants/abilityOption';
import { useApiFetcher } from '@/hooks/useRequest';
import { useAbilityContext } from '@/hooks/utils/useAbilityContext';

export function useDashboardBalanceSummaries() {
  const fetcher = useApiFetcher({ enableCamelCaseTransform: true });
  const ability = useAbilityContext();
  const canReadReceivables = ability.can(
    ReportsAction.READ_AR_AGING_SUMMARY,
    AbilitySubject.Report,
  );
  const canReadPayables = ability.can(
    ReportsAction.READ_AP_AGING_SUMMARY,
    AbilitySubject.Report,
  );

  const receivables = useQuery({
    queryKey: [DASHBOARD_ROUTES.RECEIVABLES],
    queryFn: () => fetchDashboardReceivables(fetcher),
    enabled: canReadReceivables,
  });
  const payables = useQuery({
    queryKey: [DASHBOARD_ROUTES.PAYABLES],
    queryFn: () => fetchDashboardPayables(fetcher),
    enabled: canReadPayables,
  });

  return {
    receivables: canReadReceivables ? receivables : undefined,
    payables: canReadPayables ? payables : undefined,
  };
}
