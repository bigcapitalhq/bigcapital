import { Button, Callout, Intent } from '@blueprintjs/core';
import { useFormikContext } from 'formik';
import { useMemo } from 'react';
import intl from 'react-intl-universal';
import { useCategorizeTransactionBoot } from './CategorizeTransactionBoot';
import type { CategorizeTransactionFormValues } from './_utils';
import type { Account } from '@bigcapital/sdk-ts';
import { Group, Stack } from '@/components';
import { Features } from '@/constants';
import { AbilitySubject, CashflowAction } from '@/constants/abilityOption';
import { useCategorizeTransactionTabsBoot } from '@/containers/CashFlow/CategorizeTransactionAside/CategorizeTransactionTabsBoot';
import {
  useDismissBankCategorizationSuggestion,
  useSuggestBankTransactionCategory,
} from '@/hooks/query/banking';
import { useFeatureCan } from '@/hooks/state';
import { useAbilityContext } from '@/hooks/utils';
import { nestedArrayToflatten } from '@/utils';

/** Offers on-demand help only for a single unrecognized row in an opted-in organization. */
export function BankCategorizationSuggestion() {
  const { featureCan } = useFeatureCan();
  const ability = useAbilityContext();
  const { uncategorizedTransactionIds } = useCategorizeTransactionTabsBoot();
  const { autofillCategorizeValues } = useCategorizeTransactionBoot();
  const { values } = useFormikContext<CategorizeTransactionFormValues>();
  if (
    !featureCan(Features.BankCategorizationSuggestions) ||
    !ability.can(CashflowAction.View, AbilitySubject.Cashflow) ||
    !ability.can(CashflowAction.Create, AbilitySubject.Cashflow) ||
    uncategorizedTransactionIds?.length !== 1 ||
    !autofillCategorizeValues?.amount ||
    autofillCategorizeValues.isRecognized ||
    !['other_income', 'other_expense'].includes(values.transactionType)
  ) {
    return null;
  }

  return (
    <div aria-live="polite" style={{ marginBottom: 18 }}>
      <SuggestionReview transactionId={uncategorizedTransactionIds[0]} />
    </div>
  );
}

/** Keeps the result local to the selected row and waits for explicit approval before filling fields. */
function SuggestionReview({ transactionId }: { transactionId: number }) {
  const { setSelectedTabId } = useCategorizeTransactionTabsBoot();
  const { accounts, autofillCategorizeValues } = useCategorizeTransactionBoot();
  const { values, setValues, isSubmitting } =
    useFormikContext<CategorizeTransactionFormValues>();
  const request = useSuggestBankTransactionCategory();
  const dismiss = useDismissBankCategorizationSuggestion();
  const result = request.data;
  const account = useMemo(
    /** Resolves the label once per suggestion, including nested accounts. */
    () => {
      if (!result?.creditAccountId) return;
      return nestedArrayToflatten(accounts ?? []).find(
        /** Rejects locally deactivated accounts. */
        (item: Account) =>
          item.id === result.creditAccountId && item.active !== false,
      );
    },
    [accounts, result?.creditAccountId],
  );

  /** Requests a suggestion without changing the categorization form. */
  function suggest() {
    request.mutate(transactionId);
  }

  /** Opens the existing matching workflow without accepting a match. */
  function reviewMatch() {
    setSelectedTabId('matching');
  }

  if (!result) {
    return (
      <Group spacing={8}>
        <Button
          type="button"
          intent={Intent.PRIMARY}
          variant="outlined"
          loading={request.isPending}
          disabled={isSubmitting}
          onClick={suggest}
        >
          {intl.get('banking.suggestion.request')}
        </Button>
        {request.isError && (
          <span>{intl.get('banking.suggestion.failed')}</span>
        )}
      </Group>
    );
  }
  if (result.status === 'review_match') {
    return (
      <Callout intent={Intent.WARNING} icon="duplicate">
        <Stack spacing={8} align="flex-start">
          {intl.get('banking.suggestion.possible_match')}
          <Button type="button" onClick={reviewMatch} disabled={isSubmitting}>
            {intl.get('banking.suggestion.review_match')}
          </Button>
        </Stack>
      </Callout>
    );
  }
  if (dismiss.isSuccess || result.status === 'dismissed') {
    return <span>{intl.get('banking.suggestion.dismissed')}</span>;
  }
  const {
    suggestionId,
    creditAccountId,
    transactionType,
    source,
    historyCount,
  } = result;
  const expectedType = autofillCategorizeValues?.isDepositTransaction
    ? 'other_income'
    : 'other_expense';
  if (
    result.status !== 'suggested' ||
    !suggestionId ||
    !creditAccountId ||
    !account ||
    transactionType !== expectedType ||
    !source ||
    (source === 'history' && !historyCount)
  ) {
    return <span>{intl.get('banking.suggestion.unavailable')}</span>;
  }

  /** Applies only the suggested category and counter-account and attaches review metadata. */
  const applySuggestion = () => {
    void setValues({
      ...values,
      transactionType,
      creditAccountId,
      suggestionId,
    });
  };

  /** Discards the suggestion while preserving all manual entries. */
  const dismissSuggestion = () => dismiss.mutate(suggestionId);

  const fromHistory = source === 'history';
  return (
    <Callout
      icon={fromHistory ? 'history' : 'lightbulb'}
      intent={Intent.PRIMARY}
      title={intl.get(
        fromHistory ? 'banking.suggestion.history' : 'banking.suggestion.ai',
      )}
    >
      <Stack spacing={6}>
        <strong>
          {intl.get(`banking.suggestion.${transactionType}`)} → {account.name}
        </strong>
        <span>
          {fromHistory
            ? intl.get('banking.suggestion.evidence', { count: historyCount })
            : intl.get('banking.suggestion.description')}
        </span>
        {values.suggestionId === suggestionId ? (
          <span>{intl.get('banking.suggestion.applied')}</span>
        ) : (
          <Group spacing={6}>
            <Button
              type="button"
              size="small"
              intent={Intent.PRIMARY}
              disabled={isSubmitting || dismiss.isPending}
              onClick={applySuggestion}
            >
              {intl.get('banking.suggestion.use')}
            </Button>
            <Button
              type="button"
              size="small"
              variant="minimal"
              loading={dismiss.isPending}
              disabled={isSubmitting}
              onClick={dismissSuggestion}
            >
              {intl.get('banking.suggestion.dismiss')}
            </Button>
            {dismiss.isError && (
              <span>{intl.get('banking.suggestion.dismiss_failed')}</span>
            )}
          </Group>
        )}
      </Stack>
    </Callout>
  );
}
