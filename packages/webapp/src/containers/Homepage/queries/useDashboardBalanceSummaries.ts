import { AbilitySubject, ReportsAction } from '@/constants/abilityOption';
import {
  useDashboardPayablesQuery,
  useDashboardReceivablesQuery,
} from '@/hooks/query/dashboard/queries';
import { useAbilityContext } from '@/hooks/utils/useAbilityContext';

export function useDashboardBalanceSummaries() {
  const ability = useAbilityContext();
  const canReadReceivables = ability.can(
    ReportsAction.READ_AR_AGING_SUMMARY,
    AbilitySubject.Report,
  );
  const canReadPayables = ability.can(
    ReportsAction.READ_AP_AGING_SUMMARY,
    AbilitySubject.Report,
  );

  const receivables = useDashboardReceivablesQuery({
    enabled: canReadReceivables,
  });
  const payables = useDashboardPayablesQuery({
    enabled: canReadPayables,
  });

  return {
    receivables: canReadReceivables ? receivables : undefined,
    payables: canReadPayables ? payables : undefined,
  };
}
