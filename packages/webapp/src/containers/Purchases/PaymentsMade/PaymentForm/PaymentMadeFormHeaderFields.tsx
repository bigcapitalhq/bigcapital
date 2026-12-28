import { Button, ControlGroup, Position } from '@blueprintjs/core';
import { CalendarIcon } from '@blueprintjs/icons/next';
import { css } from '@emotion/css';
import { useTheme } from '@emotion/react';
import { useFormikContext } from 'formik';
import { isEmpty } from 'lodash';
import { useMemo, useRef } from 'react';
import intl from 'react-intl-universal';
import styled from 'styled-components';
import { PaymentMadeExchangeRateInputField } from './components';
import { usePaymentMadeFormContext } from './PaymentMadeFormProvider';
import {
  accountsFieldShouldUpdate,
  vendorsFieldShouldUpdate,
  amountPaymentEntries,
  fullAmountPaymentEntries,
  type PaymentMadeFormValues,
} from './utils';
import type { Theme } from '@xstyled/emotion';
import {
  FFormGroup,
  AccountsSelect,
  FieldRequiredHint,
  InputPrependText,
  Money,
  Hint,
  VendorDrawerLink,
} from '@/components';
import {
  FDateInput,
  FInputGroup,
  FMoneyInputGroup,
  Stack,
  FormattedMessage as T,
  VendorsSelect,
} from '@/components';
import { ACCOUNT_TYPE } from '@/constants/accountTypes';
import { useDateInputFormatter } from '@/hooks';
import { safeSumBy, toSafeNumber } from '@/utils';

type VendorContact = {
  id: string | number;
  currencyCode?: string;
};

const getFieldsStyle = (theme: Theme) => css`
  .${theme.bpPrefix}-form-group {
    margin-bottom: 0;

    &.${theme.bpPrefix}-inline {
      max-width: 450px;
    }
    .${theme.bpPrefix}-label {
      min-width: 150px;
      font-weight: 500;
    }
    .${theme.bpPrefix}-form-content {
      width: 100%;
    }
  }
`;

/**
 * Payment made form header fields.
 */
function PaymentMadeFormHeaderFieldsInner() {
  const {
    values: { amount, entries, currencyCode },
    setFieldValue,
  } = useFormikContext<PaymentMadeFormValues>();

  const theme = useTheme() as Theme;
  const dateInputFormatter = useDateInputFormatter();
  const fieldsClassName = getFieldsStyle(theme);

  const { accounts } = usePaymentMadeFormContext();

  const amountOnFocus = useRef(0);
  const payableFullAmount = useMemo(
    () => safeSumBy(entries, 'dueAmount'),
    [entries],
  );

  /** Applies the full outstanding balance to each of the vendor's bills. */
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

  /** Distributes a changed amount across the currently loaded bills. */
  const onFullAmountBlur = (value?: string | number) => {
    const nextAmount = toSafeNumber(value);
    if (nextAmount === amountOnFocus.current) return;

    setFieldValue('entries', amountPaymentEntries(nextAmount, entries));
  };

  return (
    <Stack spacing={18} flex={1} className={fieldsClassName}>
      {/* ------------ Vendor name ------------ */}
      <PaymentFormVendorSelect />

      {/* ----------- Exchange rate ----------- */}
      <PaymentMadeExchangeRateInputField
        name={'exchangeRate'}
        formGroupProps={{ label: ' ', inline: true }}
      />

      {/* ------------ Payment date ------------ */}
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
          popoverProps={{ position: Position.BOTTOM, minimal: true }}
          inputProps={{ leftIcon: <CalendarIcon /> }}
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
            <Button
              type="button"
              onClick={handleReceiveFullAmountClick}
              className={'receive-full-amount'}
              small={true}
              minimal={true}
            >
              <T id={'receive_full_amount'} /> (
              <Money amount={payableFullAmount} currency={currencyCode} />)
            </Button>
          )}
        </>
      </FFormGroup>

      {/* ------------ Payment number ------------ */}
      <FFormGroup
        name={'paymentNumber'}
        label={intl.get('payment_no')}
        inline={true}
        fastField
      >
        <FInputGroup name={'paymentNumber'} fastField />
      </FFormGroup>

      {/* ------------ Payment account ------------ */}
      <FFormGroup
        name={'paymentAccountId'}
        label={intl.get('payment_account')}
        labelInfo={<FieldRequiredHint />}
        // Forward the account field update check to Formik’s FastField.
        shouldUpdate={accountsFieldShouldUpdate}
        inline={true}
        fastField={true}
      >
        <AccountsSelect
          name={'paymentAccountId'}
          items={accounts ?? []}
          placeholder={<T id={'select_payment_account'} />}
          labelInfo={<FieldRequiredHint />}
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

      {/* ------------ Reference ------------ */}
      <FFormGroup
        name={'reference'}
        label={intl.get('reference')}
        inline={true}
        fastField
      >
        <FInputGroup name={'reference'} fastField />
      </FFormGroup>
    </Stack>
  );
}

/**
 * Vendor select field of payment made form.
 */
function PaymentFormVendorSelect() {
  const { values, setFieldValue } = useFormikContext<PaymentMadeFormValues>();

  const { vendors, isNewMode, setPaymentVendorId } =
    usePaymentMadeFormContext();
  const shouldUpdateDeps = useMemo(() => ({ items: vendors }), [vendors]);

  /** Selects the vendor and clears the previous vendor's payment amount. */
  const handleVendorChange = (contact: VendorContact) => {
    if (contact.id !== values.vendorId) {
      setFieldValue('amount', '');
    }
    setFieldValue('vendorId', contact.id);
    setFieldValue('currencyCode', contact.currencyCode);
    setPaymentVendorId(Number(contact.id));
  };

  return (
    <FFormGroup
      name={'vendorId'}
      label={intl.get('vendor_name')}
      labelInfo={<FieldRequiredHint />}
      inline={true}
      fastField={true}
      // Refresh the group when the drawer adds a vendor.
      shouldUpdate={vendorsFieldShouldUpdate}
      shouldUpdateDeps={shouldUpdateDeps}
    >
      <>
        <VendorsSelect
          name={'vendorId'}
          items={vendors}
          placeholder={<T id={'select_vender_account'} />}
          onItemChange={handleVendorChange}
          disabled={!isNewMode}
          allowCreate={true}
          fastField={true}
          shouldUpdate={vendorsFieldShouldUpdate}
          shouldUpdateDeps={shouldUpdateDeps}
        />
        {values.vendorId && (
          <VendorButtonLink vendorId={Number(values.vendorId)}>
            <T id={'view_vendor_details'} />
          </VendorButtonLink>
        )}
      </>
    </FFormGroup>
  );
}

export const PaymentMadeFormHeaderFields = PaymentMadeFormHeaderFieldsInner;

const VendorButtonLink = styled(VendorDrawerLink)`
  font-size: 11px;
  margin-top: 6px;
`;
