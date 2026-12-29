import { Button, Classes, Intent } from '@blueprintjs/core';
import { Form, useFormikContext } from 'formik';
import React from 'react';
import intl from 'react-intl-universal';
import { useAccountDialogContext } from './AccountDialogProvider';
import { AccountReportGuide } from './AccountReportGuide';
import { parentAccountShouldUpdate } from './utils';
import type { AccountFormValues } from './types';
import {
  If,
  FieldRequiredHint,
  AccountsSelect,
  AccountsTypesSelect,
  CurrencySelect,
  FormattedMessage as T,
  FFormGroup,
  FInputGroup,
  FCheckbox,
  FTextArea,
} from '@/components';
import { FOREIGN_CURRENCY_ACCOUNTS } from '@/constants/accountTypes';
import { useAutofocus } from '@/hooks';
import styles from '@/style/pages/Accounts/AccountFormDialog.module.scss';

interface AccountFormDialogFieldsProps {
  onClose: () => void;
  action?: string;
}

/**
 * Renders the account fields and shows where the selected type appears in reports.
 */
export function AccountDialogFormContent({
  // #ownProps
  onClose,
  action,
}: AccountFormDialogFieldsProps): React.ReactElement {
  const { values, isSubmitting, setValues, getFieldMeta } =
    useFormikContext<AccountFormValues>();
  const accountNameFieldRef = useAutofocus<HTMLInputElement>();
  const { fieldsDisabled, currencies, accounts, accountsTypes } =
    useAccountDialogContext();

  /**
   * Validate the new type and its dependent fields together.
   */
  const handleAccountTypeSelect = ({ key: accountType }: { key: string }) => {
    if (accountType === values.accountType) {
      return;
    }
    setValues(
      /**
       * Clear dependent selections while preserving the latest form edits.
       */
      (current) => ({
        ...current,
        accountType,
        currencyCode: '',
        parentAccountId: '',
      }),
    );
  };

  /**
   * Shows the field's validation error in place of its hint until corrected.
   */
  const getFieldGroupProps = (name: string, hintId: string) => {
    const { touched, error } = getFieldMeta(name);
    return {
      name,
      inline: true,
      fastField: true,
      helperText: (
        <span id={hintId}>{touched && error ? error : intl.get(hintId)}</span>
      ),
    };
  };

  return (
    <Form className={styles.form}>
      <div className={Classes.DIALOG_BODY}>
        <FFormGroup
          {...getFieldGroupProps('accountType', 'account_type_hint')}
          label={intl.get('account_type')}
          labelInfo={<FieldRequiredHint />}
        >
          <AccountsTypesSelect
            name={'accountType'}
            items={accountsTypes ?? []}
            buttonProps={{
              id: 'accountType',
              'aria-describedby': 'account_type_hint',
            }}
            onItemSelect={handleAccountTypeSelect}
            disabled={fieldsDisabled.accountType}
            popoverProps={{ minimal: true, matchTargetWidth: true }}
            fill={true}
          />
        </FFormGroup>

        <FFormGroup
          {...getFieldGroupProps('name', 'account_name_hint')}
          label={intl.get('account_name')}
          labelInfo={<FieldRequiredHint />}
        >
          <FInputGroup
            inputRef={accountNameFieldRef}
            name={'name'}
            aria-describedby="account_name_hint"
            data-testId={'account-name-input'}
            fastField={true}
          />
        </FFormGroup>

        <FFormGroup
          {...getFieldGroupProps('code', 'account_code_hint')}
          label={intl.get('account_code')}
        >
          <FInputGroup
            name={'code'}
            aria-describedby="account_code_hint"
            data-testId={'account-code-input'}
            fastField={true}
          />
        </FFormGroup>

        <FFormGroup
          {...getFieldGroupProps('subaccount', 'sub_account_hint')}
          label={' '}
        >
          <FCheckbox
            inline={true}
            label={intl.get('sub_account')}
            name={'subaccount'}
            aria-describedby="sub_account_hint"
            fastField={true}
          />
        </FFormGroup>

        {values.subaccount && (
          <FFormGroup
            key={values.accountType}
            {...getFieldGroupProps('parentAccountId', 'parent_account_hint')}
            label={intl.get('parent_account')}
          >
            <AccountsSelect
              name={'parentAccountId'}
              items={accounts ?? []}
              shouldUpdate={parentAccountShouldUpdate}
              placeholder={<T id={'select_parent_account'} />}
              filterByTypes={[values.accountType]}
              buttonProps={{
                id: 'parentAccountId',
                'aria-describedby': 'parent_account_hint',
              }}
              fastField={true}
              fill={true}
              allowCreate={true}
            />
          </FFormGroup>
        )}

        <If condition={FOREIGN_CURRENCY_ACCOUNTS.includes(values.accountType)}>
          {/*------------ Currency  ----------- */}
          <FFormGroup
            {...getFieldGroupProps('currencyCode', 'account_currency_hint')}
            label={intl.get('currency')}
          >
            <CurrencySelect
              name={'currencyCode'}
              currencies={currencies ?? []}
              buttonProps={{
                id: 'currencyCode',
                'aria-describedby': 'account_currency_hint',
              }}
              popoverProps={{ minimal: true }}
              fastField
              fill
            />
          </FFormGroup>
        </If>

        <FFormGroup
          {...getFieldGroupProps('description', 'account_description_hint')}
          label={intl.get('description')}
        >
          <FTextArea
            name={'description'}
            aria-describedby="account_description_hint"
            autoResize={true}
            fill
            fastField
          />
        </FFormGroup>
      </div>

      <div className={Classes.DIALOG_FOOTER}>
        <div className={Classes.DIALOG_FOOTER_ACTIONS}>
          <Button
            disabled={isSubmitting}
            onClick={onClose}
            className={styles.closeButton}
          >
            <T id={'close'} />
          </Button>

          <Button
            intent={Intent.PRIMARY}
            loading={isSubmitting}
            className={styles.submitButton}
            type="submit"
          >
            {action === 'edit' ? <T id={'edit'} /> : <T id={'submit'} />}
          </Button>
        </div>
      </div>

      <AccountReportGuide accountType={values.accountType} />
    </Form>
  );
}
