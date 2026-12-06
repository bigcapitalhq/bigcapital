import { Callout, Intent } from '@blueprintjs/core';
import { createContext, useContext, type ReactNode } from 'react';
import intl from 'react-intl-universal';
import type {
  AccountsList,
  CurrenciesListResponse,
  ManualJournalTemplate,
  ManualJournalTemplateBody,
  TaxRatesListResponse,
} from '@bigcapital/sdk-ts';
import { DashboardInsider } from '@/components';
import { useJournalTaxRates } from '@/containers/Accounting/MakeJournal/useJournalTaxRates';
import {
  useManualJournalTemplate,
  useSaveManualJournalTemplate,
} from '@/ee/journal-templates/hooks/query/queries';
import {
  useAccounts,
  useCurrencies,
  useCurrentOrganization,
} from '@/hooks/query';

interface JournalTemplateFormContextValue {
  accounts: AccountsList;
  currencies: CurrenciesListResponse;
  baseCurrency: string;
  template: ManualJournalTemplate | undefined;
  taxRates: TaxRatesListResponse | undefined;
  saveTemplate: (values: ManualJournalTemplateBody) => Promise<void>;
}

const JournalTemplateFormContext = createContext<
  JournalTemplateFormContextValue | undefined
>(undefined);

export function useJournalTemplateFormContext() {
  const context = useContext(JournalTemplateFormContext);
  if (!context) {
    throw new Error(
      'useJournalTemplateFormContext must be used within JournalTemplateFormBoot',
    );
  }
  return context;
}

interface JournalTemplateFormBootProps {
  templateIdParam?: string;
  children: ReactNode;
}

export function JournalTemplateFormBoot({
  templateIdParam,
  children,
}: JournalTemplateFormBootProps) {
  const requestedId = Number(templateIdParam);
  const templateId =
    Number.isSafeInteger(requestedId) && requestedId > 0
      ? requestedId
      : undefined;
  const hasInvalidId =
    templateIdParam !== undefined && templateId === undefined;

  const template = useManualJournalTemplate(templateId);
  const accounts = useAccounts();
  const currencies = useCurrencies();
  const organization = useCurrentOrganization();
  const { taxRates, isTaxRatesLoading } = useJournalTaxRates();
  const { mutateAsync: saveTemplate } =
    useSaveManualJournalTemplate(templateId);

  const requiredQueries = [template, accounts, currencies, organization];
  const isLoading =
    requiredQueries.some((query) => query.isLoading) || isTaxRatesLoading;
  const hasLoadError =
    hasInvalidId ||
    requiredQueries.some((query) => query.isError && !query.data);

  const context: JournalTemplateFormContextValue = {
    accounts: accounts.data ?? [],
    currencies: currencies.data ?? [],
    baseCurrency: organization.data?.metadata?.baseCurrency ?? '',
    template: template.data,
    taxRates,
    saveTemplate,
  };

  return (
    <DashboardInsider loading={isLoading} name="journal-template-form">
      {hasLoadError ? (
        <Callout intent={Intent.DANGER}>
          {intl.get('journal_template.load_error')}
        </Callout>
      ) : (
        <JournalTemplateFormContext.Provider
          key={templateIdParam ?? 'new'}
          value={context}
        >
          {children}
        </JournalTemplateFormContext.Provider>
      )}
    </DashboardInsider>
  );
}
