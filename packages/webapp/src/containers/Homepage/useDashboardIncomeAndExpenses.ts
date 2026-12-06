import {
  DASHBOARD_ROUTES,
  fetchDashboardIncomeAndExpenses,
} from '@bigcapital/sdk-ts';
import { useQuery } from '@tanstack/react-query';
import { formatISO } from 'date-fns';
import { AbilitySubject, ReportsAction } from '@/constants/abilityOption';
import { useAuthOrganizationId } from '@/hooks/state/authentication';
import { useApiFetcher } from '@/hooks/useRequest';
import { useAbilityContext } from '@/hooks/utils/useAbilityContext';

export function useDashboardIncomeAndExpenses(start: Date, end: Date) {
  const fetcher = useApiFetcher({ enableCamelCaseTransform: true });
  const organizationId = useAuthOrganizationId();
  const ability = useAbilityContext();
  const canRead = ability.can(
    ReportsAction.READ_PROFIT_LOSS,
    AbilitySubject.Report,
  );
  const query = {
    fromDate: formatISO(start, { representation: 'date' }),
    toDate: formatISO(end, { representation: 'date' }),
  };

  const result = useQuery({
    queryKey: [DASHBOARD_ROUTES.INCOME_AND_EXPENSES, organizationId, query],
    queryFn: () => fetchDashboardIncomeAndExpenses(fetcher, query),
    enabled: canRead,
  });

  return canRead ? result : undefined;
}
