import { categorizeTransactionsBulk } from '@bigcapital/sdk-ts';
import { Intent } from '@blueprintjs/core';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Formik, Form, FormikHelpers } from 'formik';
import * as FF from 'fp-ts/function';
import React from 'react';
import intl from 'react-intl-universal';
import styled from 'styled-components';
import {
  tranformToRequest,
  useCategorizeTransactionFormInitialValues,
} from './_utils';
import { CreateCategorizeTransactionSchema } from './CategorizeTransactionForm.schema';
import { CategorizeTransactionFormContent } from './CategorizeTransactionFormContent';
import { CategorizeTransactionFormFooter } from './CategorizeTransactionFormFooter';
import type { CategorizeTransactionFormValues } from './_utils';
import type { WithBankingActionsProps } from '@/containers/CashFlow/withBankingActions';
import type { CategorizeTransactionBody } from '@bigcapital/sdk-ts';
import { AppToaster } from '@/components';
import { NS } from '@/constants/classes';
import { useCategorizeTransactionTabsBoot } from '@/containers/CashFlow/CategorizeTransactionAside/CategorizeTransactionTabsBoot';
import { withBankingActions } from '@/containers/CashFlow/withBankingActions';
import { invalidateBankingQueries } from '@/hooks/query/banking/invalidate-banking';
import { bankingKeys } from '@/hooks/query/banking/query-keys';
import { useApiFetcher } from '@/hooks/useRequest';

interface CategorizeTransactionFormRootProps
  extends Pick<WithBankingActionsProps, 'closeMatchingTransactionAside'> {}

/**
 * Categorize cashflow transaction form dialog content.
 */
function CategorizeTransactionFormRoot({
  // #withBankingActions
  closeMatchingTransactionAside,
}: CategorizeTransactionFormRootProps) {
  const { uncategorizedTransactionIds } = useCategorizeTransactionTabsBoot();
  const fetcher = useApiFetcher();
  const queryClient = useQueryClient();
  const { mutateAsync: categorizeBulk } = useMutation<
    void,
    Error,
    CategorizeTransactionBody
  >({
    /** Posts the reviewed values through the standard bank categorization command. */
    mutationFn: (body) => categorizeTransactionsBulk(fetcher, body),
    /** Refreshes the register and account balances after posting. */
    onSuccess: () => {
      invalidateBankingQueries(queryClient);
    },
  });

  // Form initial values in create and edit mode.
  const initialValues = useCategorizeTransactionFormInitialValues();

  // Callbacks handles form submit.
  /** Saves the reviewed fields and reloads stale suggestions before another attempt. */
  const handleFormSubmit = (
    values: CategorizeTransactionFormValues,
    {
      setSubmitting,
      setErrors,
    }: FormikHelpers<CategorizeTransactionFormValues>,
  ) => {
    const _values = tranformToRequest(values, uncategorizedTransactionIds);

    setSubmitting(true);
    categorizeBulk(_values)
      .then(
        /** Closes the panel only after the booking succeeds. */
        () => {
          setSubmitting(false);

          AppToaster.show({
            message: 'The uncategorized transaction has been categorized.',
            intent: Intent.SUCCESS,
          });
          closeMatchingTransactionAside();
        },
      )
      .catch(
        /** Handles the SDK error shape as well as the legacy branch validation response. */
        (err: {
          status?: number;
          data?: { errors?: Array<{ type: string }> };
          response?: { data?: { errors?: Array<{ type: string }> } };
        }) => {
          setSubmitting(false);
          if (err.status === 409 && _values.suggestionId) {
            invalidateBankingQueries(queryClient);
            void queryClient.resetQueries({
              queryKey: bankingKeys.autofillCategorize(
                uncategorizedTransactionIds,
              ),
              exact: true,
            });
            AppToaster.show({
              message: intl.get('banking.suggestion.stale'),
              intent: Intent.WARNING,
            });
          } else if (
            (err.data ?? err.response?.data)?.errors?.some(
              /** Identifies missing branch validation. */
              (e) => e.type === 'BRANCH_ID_REQUIRED',
            )
          ) {
            setErrors({
              branchId: 'The branch is required.',
            });
          } else {
            AppToaster.show({
              message: 'Something went wrong!',
              intent: Intent.DANGER,
            });
          }
        },
      );
  };

  return (
    <Formik
      validationSchema={CreateCategorizeTransactionSchema}
      initialValues={initialValues}
      onSubmit={handleFormSubmit}
    >
      <FormRoot>
        <CategorizeTransactionFormContent />
        <CategorizeTransactionFormFooter />
      </FormRoot>
    </Formik>
  );
}

export const CategorizeTransactionForm = FF.pipe(
  CategorizeTransactionFormRoot,
  withBankingActions,
);

const FormRoot = styled(Form)`
  display: flex;
  flex-direction: column;
  flex: 1 1 auto;

  .${NS}-form-group .${NS}-form-content {
    flex: 1 0;
  }
  .${NS}-form-group .${NS}-label {
    width: 140px;
  }
  .${NS}-form-group {
    margin-bottom: 18px;
  }
`;
