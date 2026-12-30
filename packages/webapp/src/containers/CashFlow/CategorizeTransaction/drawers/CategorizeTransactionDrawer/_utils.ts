import { toNumber } from 'lodash';
import { useCategorizeTransactionBoot } from './CategorizeTransactionBoot';
import type { GetAutofillCategorizeTransaction } from '@/hooks/query/banking';
import type { CategorizeTransactionBody } from '@bigcapital/sdk-ts';
import { transformToForm } from '@/utils';

export interface CategorizeTransactionFormValues {
  amount: string;
  date: string;
  creditAccountId: string | number;
  debitAccountId: string;
  exchangeRate: string;
  transactionType: string;
  referenceNo: string;
  description: string;
  branchId: string | number | null;
  suggestionId?: number;
}

// Default initial form values.
export const defaultInitialValues: CategorizeTransactionFormValues = {
  amount: '',
  date: '',
  creditAccountId: '',
  debitAccountId: '',
  exchangeRate: '1',
  transactionType: '',
  referenceNo: '',
  description: '',
  branchId: '',
};

/** Keeps only values backed by editable categorization fields. */
export const transformToCategorizeForm = (
  autofillCategorizeTransaction:
    | GetAutofillCategorizeTransaction
    | null
    | undefined,
) => {
  return transformToForm(autofillCategorizeTransaction, defaultInitialValues);
};

/** Associates a reviewed suggestion with the booking only after the user applies it. */
export const tranformToRequest = (
  formValues: CategorizeTransactionFormValues,
  uncategorizedTransactionIds: Array<number>,
): CategorizeTransactionBody => {
  return {
    date: formValues.date,
    creditAccountId: toNumber(formValues.creditAccountId) ?? 0,
    referenceNo: formValues.referenceNo,
    transactionType: formValues.transactionType,
    exchangeRate: toNumber(formValues.exchangeRate) ?? 1,
    description: formValues.description,
    branchId: toNumber(formValues.branchId),
    uncategorizedTransactionIds,
    suggestionId: formValues.suggestionId,
  };
};

/**
 * Categorize transaction form initial values.
 */
export const useCategorizeTransactionFormInitialValues =
  (): CategorizeTransactionFormValues => {
    const { primaryBranch, autofillCategorizeValues } =
      useCategorizeTransactionBoot();

    return {
      ...defaultInitialValues,
      /**
       * We only care about the fields in the form. Previously unfilled optional
       * values such as `notes` come back from the API as null, so remove those
       * as well.
       */
      ...transformToCategorizeForm(autofillCategorizeValues),

      /** Assign the primary branch id as default value. */
      branchId: primaryBranch?.id || null,
    };
  };
