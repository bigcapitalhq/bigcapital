import { DASHBOARD_ROUTES, fetchDashboardNetProfit } from '@bigcapital/sdk-ts';
import { useQuery } from '@tanstack/react-query';
import { formatISO } from 'date-fns';
import type { DashboardNetProfitQuery } from '@bigcapital/sdk-ts';
import { AbilitySubject, ReportsAction } from '@/constants/abilityOption';
import { useAuthOrganizationId } from '@/hooks/state/authentication';
import { useApiFetcher } from '@/hooks/useRequest';
import { useAbilityContext } from '@/hooks/utils/useAbilityContext';

export function useDashboardNetProfit(
  start: Date,
  end: Date,
  comparison: NonNullable<DashboardNetProfitQuery['comparison']>,
) {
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
    comparison,
  };

  const profit = useQuery({
    queryKey: [DASHBOARD_ROUTES.NET_PROFIT, organizationId, query],
    queryFn: () => fetchDashboardNetProfit(fetcher, query),
    enabled: canRead,
  });

  return canRead ? profit : undefined;
}
