import React, { createContext, useState } from 'react';
import type {
  ManualJournal,
  ManualJournalTemplate,
  CreateManualJournalBody,
  EditManualJournalBody,
  AccountsList,
  BranchesListResponse,
  CurrenciesListResponse,
  ContactsAutoCompleteResponse,
  SettingsGroup,
  TrackingCategoriesList,
} from '@bigcapital/sdk-ts';
import { DashboardInsider } from '@/components';
import { Features } from '@/constants';
import {
  useAccounts,
  useAutoCompleteContacts,
  useCurrencies,
  useJournal,
  useCreateJournal,
  useEditJournal,
  useBranches,
  useSettingsManualJournals,
  useTrackingCategories,
  useManualJournalTemplate,
} from '@/hooks/query';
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
  manualJournal: ManualJournal | undefined;
  template: ManualJournalTemplate | undefined;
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
  templateId?: number;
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
  templateId,
  query,
  ...props
}: MakeJournalProviderProps) {
  // Features guard.
  const { featureCan } = useFeatureCan();
  const isBranchFeatureCan = featureCan(Features.Branches);
  const isTrackingCategoriesFeatureCan = featureCan(
    Features.TrackingCategories,
  );
  const isNewMode = !journalId;

  // Load the accounts list.
  const { data: accounts, isLoading: isAccountsLoading } = useAccounts();

  // Load the customers list.
  const { data: contacts, isLoading: isContactsLoading } =
    useAutoCompleteContacts();

  // Load the currencies list.
  const { data: currencies, isLoading: isCurrenciesLoading } = useCurrencies();

  // Load the details of the given manual journal.
  const { data: manualJournal, isLoading: isJournalLoading } = useJournal(
    journalId ? Number(journalId) : undefined,
    {
      enabled: !!journalId,
    },
  );
  // Load the template that prefills the new journal, when one is selected.
  const { data: template, isLoading: isTemplateLoading } =
    useManualJournalTemplate(
      isNewMode && featureCan(Features.ManualJournalTemplates)
        ? templateId
        : undefined,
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
    template,
    branches: branches ?? [],
    trackingCategories: trackingCategories ?? [],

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
    isNewMode,
    manualJournalsSettings,

    submitPayload,
    setSubmitPayload,
  };

  return (
    <DashboardInsider
      loading={
        isJournalLoading ||
        isTemplateLoading ||
        isAccountsLoading ||
        isCurrenciesLoading ||
        isContactsLoading ||
        isSettingsLoading ||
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
