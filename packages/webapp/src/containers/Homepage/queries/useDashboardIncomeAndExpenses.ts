import { formatISO } from 'date-fns';
import { AbilitySubject, ReportsAction } from '@/constants/abilityOption';
import { useDashboardIncomeAndExpensesQuery } from '@/hooks/query/dashboard/queries';
import { useAbilityContext } from '@/hooks/utils/useAbilityContext';

export function useDashboardIncomeAndExpenses(start: Date, end: Date) {
  const ability = useAbilityContext();
  const canRead = ability.can(
    ReportsAction.READ_PROFIT_LOSS,
    AbilitySubject.Report,
  );
  const query = {
    fromDate: formatISO(start, { representation: 'date' }),
    toDate: formatISO(end, { representation: 'date' }),
  };
  const result = useDashboardIncomeAndExpensesQuery(query, {
    enabled: canRead,
  });

  return canRead ? result : undefined;
}
