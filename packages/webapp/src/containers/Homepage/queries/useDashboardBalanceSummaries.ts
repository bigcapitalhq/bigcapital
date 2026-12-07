import { SHOW_PAYABLES_SUMMARY, SHOW_RECEIVABLES_SUMMARY } from '../_constants';
import { AbilitySubject, ReportsAction } from '@/constants/abilityOption';
import {
  useDashboardPayablesQuery,
  useDashboardReceivablesQuery,
} from '@/hooks/query/dashboard/queries';
import { useAbilityContext } from '@/hooks/utils/useAbilityContext';

export function useDashboardBalanceSummaries() {
  const ability = useAbilityContext();
  const receivablesEnabled =
    SHOW_RECEIVABLES_SUMMARY &&
    ability.can(ReportsAction.READ_AR_AGING_SUMMARY, AbilitySubject.Report);
  const payablesEnabled =
    SHOW_PAYABLES_SUMMARY &&
    ability.can(ReportsAction.READ_AP_AGING_SUMMARY, AbilitySubject.Report);

  const receivables = useDashboardReceivablesQuery({
    enabled: receivablesEnabled,
  });
  const payables = useDashboardPayablesQuery({
    enabled: payablesEnabled,
  });

  return {
    receivables: receivablesEnabled ? receivables : undefined,
    payables: payablesEnabled ? payables : undefined,
  };
}
