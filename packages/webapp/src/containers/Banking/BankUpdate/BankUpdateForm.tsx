import { Callout, Intent, Spinner } from '@blueprintjs/core';
import { CalendarIcon } from '@blueprintjs/icons/next';
import { Form, Formik, useFormikContext } from 'formik';
import { snakeCase } from 'lodash';
import intl from 'react-intl-universal';
import * as Yup from 'yup';
import { categoryAccounts, t } from './bankUpdate';
import type { ResolveBankUpdateDto } from '@bigcapital/sdk-ts';
import {
  AccountsSelect,
  BranchSelect,
  FDateInput,
  FFormGroup,
  FInputGroup,
  FSelect,
  FTextArea,
} from '@/components';
import {
  Features,
  getAddMoneyInOptions,
  getAddMoneyOutOptions,
} from '@/constants';
import { useDateInputFormatter } from '@/hooks';
import { useAccounts, useBranches } from '@/hooks/query';
import { useFeatureCan } from '@/hooks/state';

export type BankUpdatePosting = NonNullable<ResolveBankUpdateDto['posting']>;

/** Load the account and branch selectors only when editing the posting. */
export function useBankUpdateChoices(editing: boolean) {
  const hasBranches = useFeatureCan().featureCan(Features.Branches);
  const loadBranches = editing && hasBranches;
  const accounts = useAccounts(undefined, { enabled: editing });
  const branches = useBranches({}, { enabled: loadBranches });
  if (accounts.isError || (loadBranches && branches.isError)) return null;
  if (!accounts.data || (loadBranches && !branches.data)) return undefined;
  return {
    accounts: accounts.data,
    branches: loadBranches ? branches.data : undefined,
  };
}

type Choices = ReturnType<typeof useBankUpdateChoices>;

/** Prefill the original categorization, clearing incompatible choices on a direction change. */
export function BankUpdateForm({
  posting,
  choices,
  date,
  isDeposit,
  accountId,
  onReview,
}: {
  posting: BankUpdatePosting;
  choices: Choices;
  date: string;
  isDeposit: boolean;
  accountId: number;
  onReview: (values: BankUpdatePosting) => void;
}) {
  if (choices === undefined) return <Spinner size={24} />;
  if (choices === null)
    return <Callout intent={Intent.DANGER}>{t('failed')}</Callout>;

  const options = isDeposit ? getAddMoneyInOptions() : getAddMoneyOutOptions();
  const type = snakeCase(posting.transactionType);
  const compatible = options.some(
    /** A change of sign requires a new category and account. */
    (option) => option.value === type,
  );
  const initialValues: BankUpdatePosting = {
    transactionNumber: posting.transactionNumber,
    currencyCode: posting.currencyCode,
    branchId: posting.branchId,
    exchangeRate: posting.exchangeRate ?? 1,
    date,
    transactionType: compatible ? type : '',
    creditAccountId: compatible ? posting.creditAccountId : 0,
    referenceNo: posting.referenceNo ?? '',
    description: posting.description ?? '',
  };
  const required = intl.get('required');
  const schema = Yup.object({
    transactionType: Yup.string().required(required),
    creditAccountId: Yup.number()
      .positive(required)
      .notOneOf([accountId], t('same_account'))
      .required(required),
    date: Yup.string().required(required),
  });

  return (
    <Formik<BankUpdatePosting>
      initialValues={initialValues}
      validationSchema={schema}
      onSubmit={onReview}
    >
      <Form id="bank-update-form">
        {!compatible && (
          <Callout intent={Intent.WARNING}>{t('direction')}</Callout>
        )}
        <PostingFields options={options} choices={choices} />
      </Form>
    </Formik>
  );
}

/** Limit offset accounts to the current category and preserve the posting's branch. */
function PostingFields({
  options,
  choices: { accounts, branches },
}: {
  options: ReturnType<typeof getAddMoneyInOptions>;
  choices: NonNullable<Choices>;
}) {
  const { values, setFieldValue } = useFormikContext<BankUpdatePosting>();
  const formatter = useDateInputFormatter();

  /** Require an explicit offset account when the category changes. */
  function changeCategory({ value }: { value: string }) {
    if (value !== values.transactionType)
      void setFieldValue('creditAccountId', 0, false);
  }

  return (
    <>
      <FFormGroup name="transactionType" label={intl.get('category')}>
        <FSelect
          name="transactionType"
          items={options}
          textAccessor="name"
          valueAccessor="value"
          buttonProps={{ autoFocus: true }}
          placeholder={intl.get('select_category')}
          onItemChange={changeCategory}
          fill
          filterable={false}
          popoverProps={{ minimal: true }}
        />
      </FFormGroup>
      <FFormGroup name="creditAccountId" label={intl.get('account')}>
        <AccountsSelect
          name="creditAccountId"
          items={accounts}
          filterByTypes={categoryAccounts[values.transactionType]?.types}
          disabled={!values.transactionType}
          placeholder={intl.get('select_account')}
          noResultsText={intl.get('no_results')}
          fill
        />
      </FFormGroup>
      <FFormGroup name="date" label={intl.get('date')}>
        <FDateInput
          name="date"
          {...formatter}
          inputProps={{ fill: true, leftElement: <CalendarIcon /> }}
          popoverProps={{ minimal: true }}
        />
      </FFormGroup>
      <FFormGroup name="referenceNo" label={intl.get('reference_no')}>
        <FInputGroup name="referenceNo" fill />
      </FFormGroup>
      {branches && (
        <FFormGroup name="branchId" label={intl.get('branch')}>
          <BranchSelect
            name="branchId"
            branches={branches}
            placeholder={intl.get('select_branch')}
            fill
          />
        </FFormGroup>
      )}
      <FFormGroup name="description" label={intl.get('description')}>
        <FTextArea name="description" fill autoResize />
      </FFormGroup>
    </>
  );
}
