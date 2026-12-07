import { formatISO } from 'date-fns';
import { AbilitySubject, ReportsAction } from '@/constants/abilityOption';
import { useDashboardCashFlowQuery } from '@/hooks/query/dashboard/queries';
import { useAbilityContext } from '@/hooks/utils/useAbilityContext';

export function useDashboardCashFlow(start: Date, end: Date) {
  const ability = useAbilityContext();
  const canRead = ability.can(
    ReportsAction.READ_CASHFLOW,
    AbilitySubject.Report,
  );
  const dates = {
    fromDate: formatISO(start, { representation: 'date' }),
    toDate: formatISO(end, { representation: 'date' }),
  };
  const cashFlow = useDashboardCashFlowQuery(dates, { enabled: canRead });

  return canRead ? cashFlow : undefined;
}
