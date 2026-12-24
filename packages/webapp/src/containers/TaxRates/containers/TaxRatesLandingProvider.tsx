import { keepPreviousData } from '@tanstack/react-query';
import { isEmpty } from 'lodash';
import { createContext, ReactNode, useContext, useState } from 'react';
import type { TaxRate } from '@bigcapital/sdk-ts';
import { DashboardInsider } from '@/components/Dashboard';
import { useTaxRates } from '@/hooks/query/tax-rates';

export interface TaxRatesLandingContextValue {
  searchKeyword: string;
  setSearchKeyword: (keyword: string) => void;
  taxRates: TaxRate[] | undefined;
  isTaxRatesFetching: boolean;
  isTaxRatesLoading: boolean;
  isEmptyStatus: boolean;
}

export interface TaxRatesLandingProviderProps {
  tableState?: unknown;
  children?: ReactNode;
}

const TaxRatesLandingContext = createContext<
  TaxRatesLandingContextValue | undefined
>(undefined);

/**
 * Cash Flow data provider.
 */
function TaxRatesLandingProvider({
  tableState,
  ...props
}: TaxRatesLandingProviderProps) {
  const [searchKeyword, setSearchKeyword] = useState('');
  // Fetch cash flow list .
  const {
    data: allTaxRates,
    isFetching: isTaxRatesFetching,
    isLoading: isTaxRatesLoading,
  } = useTaxRates({ placeholderData: keepPreviousData });

  const keyword = searchKeyword.trim().toLocaleLowerCase();
  const taxRates = keyword
    ? allTaxRates?.filter((taxRate) =>
        [taxRate.name, taxRate.code, taxRate.rate].some((value) =>
          String(value ?? '')
            .toLocaleLowerCase()
            .includes(keyword),
        ),
      )
    : allTaxRates;

  // Detarmines whether the table should show empty state.
  const isEmptyStatus = isEmpty(allTaxRates) && !isTaxRatesLoading;

  // Provider payload.
  const provider: TaxRatesLandingContextValue = {
    searchKeyword,
    setSearchKeyword,
    taxRates,
    isTaxRatesFetching,
    isTaxRatesLoading,
    isEmptyStatus,
  };

  return (
    <DashboardInsider name={'tax-rate-form'}>
      <TaxRatesLandingContext.Provider value={provider} {...props} />
    </DashboardInsider>
  );
}

const useTaxRatesLandingContext = (): TaxRatesLandingContextValue => {
  const context = useContext(TaxRatesLandingContext);
  if (!context) {
    throw new Error(
      'useTaxRatesLandingContext must be used within a TaxRatesLandingProvider.',
    );
  }
  return context;
};

export { TaxRatesLandingProvider, useTaxRatesLandingContext };
