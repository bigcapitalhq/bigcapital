import { DASHBOARD_ROUTES, fetchDashboardCashFlow } from '@bigcapital/sdk-ts';
import { useQuery } from '@tanstack/react-query';
import { formatISO } from 'date-fns';
import { AbilitySubject, ReportsAction } from '@/constants/abilityOption';
import { useApiFetcher } from '@/hooks/useRequest';
import { useAbilityContext } from '@/hooks/utils/useAbilityContext';

export function useDashboardCashFlow(start: Date, end: Date) {
  const fetcher = useApiFetcher({ enableCamelCaseTransform: true });
  const ability = useAbilityContext();
  const canRead = ability.can(
    ReportsAction.READ_CASHFLOW,
    AbilitySubject.Report,
  );
  const dates = {
    fromDate: formatISO(start, { representation: 'date' }),
    toDate: formatISO(end, { representation: 'date' }),
  };

  const cashFlow = useQuery({
    queryKey: [DASHBOARD_ROUTES.CASH_FLOW, dates],
    queryFn: () => fetchDashboardCashFlow(fetcher, dates),
    enabled: canRead,
  });

  return canRead ? cashFlow : undefined;
}
