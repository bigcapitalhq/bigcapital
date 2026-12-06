import { Features } from '@/constants';
import { AbilitySubject, TaxRateAction } from '@/constants/abilityOption';
import { useTaxRates } from '@/hooks/query/tax-rates';
import { useFeatureCan } from '@/hooks/state';
import { useAbilityContext } from '@/hooks/utils/useAbilityContext';

export function useJournalTaxRates() {
  const { featureCan } = useFeatureCan();
  const ability = useAbilityContext();
  const canViewTaxRates =
    featureCan(Features.SalesTax) &&
    ability.can(TaxRateAction.View, AbilitySubject.TaxRate);

  const { data, isLoading } = useTaxRates({ enabled: canViewTaxRates });

  return {
    taxRates: canViewTaxRates ? (data ?? []) : undefined,
    isTaxRatesLoading: isLoading,
  };
}
