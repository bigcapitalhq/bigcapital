import React, { createContext, useState } from 'react';
import { useJournalTaxRates } from './useJournalTaxRates';
import type {
  ManualJournal,
  ManualJournalProjectList,
  CreateManualJournalBody,
  EditManualJournalBody,
  AccountsList,
  BranchesListResponse,
  CurrenciesListResponse,
  ContactsAutoCompleteResponse,
  SettingsGroup,
  TaxRatesListResponse,
  TrackingCategoriesList,
} from '@bigcapital/sdk-ts';
import { DashboardInsider } from '@/components';
import { Features } from '@/constants';
import {
  useAccounts,
  useAutoCompleteContacts,
  useCurrencies,
  useCurrentOrganization,
  useJournal,
  useCreateJournal,
  useEditJournal,
  useBranches,
  useSettingsManualJournals,
  useTrackingCategories,
} from '@/hooks/query';
import { useManualJournalProjects } from '@/hooks/query/manual-journals/queries';
import { useFeatureCan } from '@/hooks/state';

type MakeJournalFormSubmitPayload = {
  redirect?: boolean;
  publish?: boolean;
  resetForm?: boolean;
};

type MakeJournalFormContextValue = {
  accounts: AccountsList;
  contacts: ContactsAutoCompleteResponse;
  currencies: CurrenciesListResponse;
  branches: BranchesListResponse;
  trackingCategories: TrackingCategoriesList;
  projects: ManualJournalProjectList;
  taxRates: TaxRatesListResponse | undefined;
  manualJournal: ManualJournal | undefined;
  submitPayload: MakeJournalFormSubmitPayload;
  isNewMode: boolean;
  manualJournalsSettings: SettingsGroup | undefined;

  createJournalMutate: (values: CreateManualJournalBody) => Promise<void>;
  editJournalMutate: (args: [number, EditManualJournalBody]) => Promise<void>;

  isAccountsLoading: boolean;
  isContactsLoading: boolean;
  isCurrenciesLoading: boolean;
  isJournalLoading: boolean;
  isFeatureLoading: boolean;
  isSettingsLoading: boolean;
  isBranchesLoading: boolean;
  isBranchesSuccess: boolean;
  isTrackingCategoriesLoading: boolean;
  setSubmitPayload: React.Dispatch<
    React.SetStateAction<MakeJournalFormSubmitPayload>
  >;
};

type MakeJournalProviderProps = {
  journalId?: number | string;
  query?: Record<string, unknown>;
  children?: React.ReactNode;
};

const MakeJournalFormContext = createContext<
  MakeJournalFormContextValue | undefined
>(undefined);

/**
 * Make journal form provider.
 */
function MakeJournalProvider({
  journalId,
  query,
  ...props
}: MakeJournalProviderProps) {
  // Features guard.
  const { featureCan } = useFeatureCan();
  const isBranchFeatureCan = featureCan(Features.Branches);
  const isTrackingCategoriesFeatureCan = featureCan(
    Features.TrackingCategories,
  );

  // Load the accounts list.
  const { data: accounts, isLoading: isAccountsLoading } = useAccounts();

  // Load the customers list.
  const { data: contacts, isLoading: isContactsLoading } =
    useAutoCompleteContacts();

  // Load the currencies list.
  const { data: currencies, isLoading: isCurrenciesLoading } = useCurrencies();
  const { isLoading: isOrganizationLoading } = useCurrentOrganization();

  // Load the details of the given manual journal.
  const { data: manualJournal, isLoading: isJournalLoading } = useJournal(
    journalId ? Number(journalId) : undefined,
    {
      enabled: !!journalId,
    },
  );
  // Create and edit journal mutations.
  const { mutateAsync: createJournalMutate } = useCreateJournal();
  const { mutateAsync: editJournalMutate } = useEditJournal();

  // Loading the journal settings.
  const { data: manualJournalsSettings, isLoading: isSettingsLoading } =
    useSettingsManualJournals();

  // Fetches the branches list.
  const {
    data: branches,
    isLoading: isBranchesLoading,
    isSuccess: isBranchesSuccess,
  } = useBranches(query, { enabled: isBranchFeatureCan });

  // Fetches the tracking categories list.
  const { data: trackingCategories, isLoading: isTrackingCategoriesLoading } =
    useTrackingCategories({ enabled: isTrackingCategoriesFeatureCan });

  const { data: projects } = useManualJournalProjects(true);
  const { taxRates } = useJournalTaxRates();

  // Submit form payload.
  const [submitPayload, setSubmitPayload] =
    useState<MakeJournalFormSubmitPayload>({});

  // Determines whether the feature lists are loading.
  const isFeatureLoading = isBranchesLoading || isTrackingCategoriesLoading;

  const provider: MakeJournalFormContextValue = {
    accounts: accounts ?? [],
    contacts: contacts ?? [],
    currencies: currencies ?? [],
    manualJournal,
    branches: branches ?? [],
    trackingCategories: trackingCategories ?? [],
    projects: projects ?? [],
    taxRates,

    createJournalMutate,
    editJournalMutate,

    isAccountsLoading,
    isContactsLoading,
    isCurrenciesLoading,
    isJournalLoading,
    isFeatureLoading,
    isSettingsLoading,
    isBranchesLoading,
    isBranchesSuccess,
    isTrackingCategoriesLoading,
    isNewMode: !journalId,
    manualJournalsSettings,

    submitPayload,
    setSubmitPayload,
  };

  return (
    <DashboardInsider
      loading={
        isJournalLoading ||
        isAccountsLoading ||
        isCurrenciesLoading ||
        isContactsLoading ||
        isSettingsLoading ||
        (!journalId && isOrganizationLoading) ||
        isTrackingCategoriesLoading
      }
      name={'make-journal-page'}
    >
      <MakeJournalFormContext.Provider value={provider} {...props} />
    </DashboardInsider>
  );
}

const useMakeJournalFormContext = (): MakeJournalFormContextValue => {
  const ctx = React.useContext(MakeJournalFormContext);
  if (!ctx) {
    throw new Error(
      'useMakeJournalFormContext must be used within a MakeJournalProvider',
    );
  }
  return ctx;
};

const useMakeJournalFormContextOptional = () =>
  React.useContext(MakeJournalFormContext);

export {
  MakeJournalProvider,
  useMakeJournalFormContext,
  useMakeJournalFormContextOptional,
};
