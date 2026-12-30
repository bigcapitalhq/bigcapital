import { Position, ControlGroup } from '@blueprintjs/core';
import { CalendarIcon } from '@blueprintjs/icons/next';
import { css } from '@emotion/css';
import { useTheme } from '@emotion/react';
import { Theme } from '@xstyled/emotion';
import { useFormikContext } from 'formik';
import { isEmpty } from 'lodash';
import React, { useMemo, useRef } from 'react';
import intl from 'react-intl-universal';
import styled from 'styled-components';
import { PaymentReceiveExchangeRateInputField } from './components';
import { usePaymentReceiveFormContext } from './PaymentReceiveFormProvider';
import { PaymentReceivePaymentNoField } from './PaymentReceivePaymentNoField';
import {
  amountPaymentEntries,
  fullAmountPaymentEntries,
  customersFieldShouldUpdate,
  accountsFieldShouldUpdate,
  type PaymentReceiveFormValues,
} from './utils';
import {
  CustomersSelect,
  FormattedMessage as T,
  FMoneyInputGroup,
  Stack,
  FDateInput,
  ButtonLink,
} from '@/components';
import {
  FFormGroup,
  AccountsSelect,
  FieldRequiredHint,
  InputPrependText,
  CustomerDrawerLink,
  Hint,
  Money,
  FInputGroup,
} from '@/components';
import { ACCOUNT_TYPE } from '@/constants/accountTypes';
import { useDateInputFormatter } from '@/hooks';
import { safeSumBy, toSafeNumber } from '@/utils';

const getHeaderFieldsStyle = (theme: Theme) => css`
  .${theme.bpPrefix}-form-group {
    margin-bottom: 0;

    &.${theme.bpPrefix}-inline {
      max-width: 470px;
    }
    .${theme.bpPrefix}-label {
      min-width: 160px;
    }
    .${theme.bpPrefix}-form-content {
      width: 100%;
    }
  }
`;

/**
 * Payment receive header fields.
 */
export function PaymentReceiveHeaderFields() {
  const theme = useTheme() as Theme;
  const styleClassName = getHeaderFieldsStyle(theme);
  const dateInputFormatter = useDateInputFormatter();

  const { accounts } = usePaymentReceiveFormContext();

  const {
    values: { amount, entries, currencyCode },
    setFieldValue,
  } = useFormikContext<PaymentReceiveFormValues>();

  const amountOnFocus = useRef(0);
  const totalDueAmount = useMemo(
    () => safeSumBy(entries, 'dueAmount'),
    [entries],
  );
  /** Applies the full outstanding balance to each of the customer's invoices. */
  const handleReceiveFullAmountClick = () => {
    const newEntries = fullAmountPaymentEntries(entries);
    const fullAmount = safeSumBy(newEntries, 'paymentAmount');

    setFieldValue('entries', newEntries);
    setFieldValue('amount', fullAmount);
  };
  /** Records the amount so tabbing through the field leaves manual allocations intact. */
  const onFullAmountFocus = () => {
    amountOnFocus.current = toSafeNumber(amount);
  };
  /** Distributes a changed amount across the currently loaded invoices. */
  const onFullAmountBlur = (value?: string | number) => {
    const nextAmount = toSafeNumber(value);
    if (nextAmount === amountOnFocus.current) return;

    setFieldValue('entries', amountPaymentEntries(nextAmount, entries));
  };

  return (
    <Stack spacing={18} flex={1} className={styleClassName}>
      {/* ------------- Customer name ------------- */}
      <PaymentReceiveCustomerSelect />

      {/* ----------- Exchange rate ----------- */}
      <PaymentReceiveExchangeRateInputField
        name={'exchangeRate'}
        formGroupProps={{ label: ' ', inline: true }}
      />

      {/* ------------- Payment date ------------- */}
      <FFormGroup
        name={'paymentDate'}
        label={intl.get('payment_date')}
        labelInfo={<FieldRequiredHint />}
        inline
        fastField
      >
        <FDateInput
          name={'paymentDate'}
          {...dateInputFormatter}
          popoverProps={{ position: Position.BOTTOM_LEFT, minimal: true }}
          inputProps={{
            leftIcon: <CalendarIcon />,
            fill: true,
          }}
          fill
          fastField
        />
      </FFormGroup>

      {/* ------------ Full amount ------------ */}
      <FFormGroup
        name={'amount'}
        label={intl.get('full_amount')}
        inline={true}
        labelInfo={<Hint />}
      >
        <>
          <ControlGroup>
            <InputPrependText text={currencyCode}>{null}</InputPrependText>
            <FMoneyInputGroup
              name={'amount'}
              onFocus={onFullAmountFocus}
              onBlurValue={onFullAmountBlur}
            />
          </ControlGroup>

          {!isEmpty(entries) && (
            <ButtonLink
              type="button"
              onClick={handleReceiveFullAmountClick}
              style={{ fontSize: '12px', marginTop: '4px' }}
            >
              <T id={'receive_full_amount'} /> (
              <Money amount={totalDueAmount} currency={currencyCode} />)
            </ButtonLink>
          )}
        </>
      </FFormGroup>

      {/* ------------ Payment receive no. ------------ */}
      <PaymentReceivePaymentNoField />

      {/* ------------ Deposit account ------------ */}
      <FFormGroup
        name={'depositAccountId'}
        label={intl.get('deposit_to')}
        inline={true}
        labelInfo={<FieldRequiredHint />}
        // Forward the account field update check to Formik’s FastField.
        shouldUpdate={accountsFieldShouldUpdate}
        fastField={true}
      >
        <AccountsSelect
          name={'depositAccountId'}
          items={accounts ?? []}
          labelInfo={<FieldRequiredHint />}
          placeholder={<T id={'select_deposit_account'} />}
          filterByTypes={[
            ACCOUNT_TYPE.CASH,
            ACCOUNT_TYPE.BANK,
            ACCOUNT_TYPE.OTHER_CURRENT_ASSET,
          ]}
          shouldUpdate={accountsFieldShouldUpdate}
          fastField={true}
          fill={true}
        />
      </FFormGroup>

      {/* ------------ Reference No. ------------ */}
      <FFormGroup
        name={'referenceNo'}
        label={intl.get('reference')}
        inline
        fastField
      >
        <FInputGroup name={'referenceNo'} fill />
      </FFormGroup>
    </Stack>
  );
}

const CustomerButtonLink = styled(CustomerDrawerLink)`
  font-size: 11px;
  margin-top: 6px;
`;

type CustomerOption = {
  id: string | number;
  currencyCode?: string;
};

/**
 * Customer select field of payment receive form.
 */
function PaymentReceiveCustomerSelect() {
  const { customers, isNewMode } = usePaymentReceiveFormContext();
  const shouldUpdateDeps = useMemo(() => ({ items: customers }), [customers]);

  const { values, setFieldValue } =
    useFormikContext<PaymentReceiveFormValues>();

  return (
    <FFormGroup
      label={intl.get('customer_name')}
      inline={true}
      labelInfo={<FieldRequiredHint />}
      name={'customerId'}
      fastField={true}
      // Refresh the group when the drawer adds a customer.
      shouldUpdate={customersFieldShouldUpdate}
      shouldUpdateDeps={shouldUpdateDeps}
    >
      <>
        <CustomersSelect
          name={'customerId'}
          items={customers}
          placeholder={<T id={'select_customer_account'} />}
          onItemChange={(customer: CustomerOption) => {
            setFieldValue('customerId', customer.id);
            setFieldValue('amount', '');
            setFieldValue('currencyCode', customer?.currencyCode);
          }}
          popoverFill={true}
          disabled={!isNewMode}
          allowCreate={true}
          fastField={true}
          shouldUpdate={customersFieldShouldUpdate}
          shouldUpdateDeps={shouldUpdateDeps}
        />
        {values.customerId && (
          <CustomerButtonLink customerId={values.customerId}>
            <T id={'view_customer_details'} />
          </CustomerButtonLink>
        )}
      </>
    </FFormGroup>
  );
}
