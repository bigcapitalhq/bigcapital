import { Position } from '@blueprintjs/core';
import { CalendarIcon } from '@blueprintjs/icons/next';
import { css } from '@emotion/css';
import { Theme, useTheme } from '@emotion/react';
import { useFormikContext } from 'formik';
import React, { useMemo } from 'react';
import intl from 'react-intl-universal';
import styled from 'styled-components';
import { CreditNoteExchangeRateInputField } from './components';
import { useCreditNoteFormContext } from './CreditNoteFormProvider';
import { CreditNoteTransactionNoField } from './CreditNoteTransactionNoField';
import { customerNameFieldShouldUpdate } from './utils';
import type { CreditNoteFormValues } from './utils';
import {
  FieldRequiredHint,
  FormattedMessage as T,
  CustomerDrawerLink,
  FFormGroup,
  FInputGroup,
  CustomersSelect,
  Stack,
  FDateInput,
} from '@/components';
import { useCustomerUpdateExRate } from '@/containers/Entries/withExRateItemEntriesPriceRecalc';
import { useDateInputFormatter } from '@/hooks';

const getCreditNoteFieldsStyle = (theme: Theme & { bpPrefix?: string }) => css`
  .${theme.bpPrefix}-form-group {
    margin-bottom: 0;

    &.${theme.bpPrefix}-inline {
      max-width: 450px;
    }
    .${theme.bpPrefix}-label {
      min-width: 150px;
    }
    .${theme.bpPrefix}-form-content {
      width: 100%;
    }
  }
`;

/**
 * Credit note form header fields.
 */
export function CreditNoteFormHeaderFields() {
  const theme = useTheme();
  const styleClassName = getCreditNoteFieldsStyle(theme);
  const dateInputFormatter = useDateInputFormatter();

  return (
    <Stack spacing={18} flex={1} className={styleClassName}>
      {/* ----------- Customer name ----------- */}
      <CreditNoteCustomersSelect />

      {/* ----------- Exchange rate ----------- */}
      <CreditNoteExchangeRateInputField />

      {/* ----------- Credit note date ----------- */}
      <FFormGroup
        name={'creditNoteDate'}
        label={intl.get('credit_note.label_credit_note_date')}
        labelInfo={<FieldRequiredHint />}
        inline
        fastField
      >
        <FDateInput
          name={'creditNoteDate'}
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

      {/* ----------- Credit note # ----------- */}
      <CreditNoteTransactionNoField />

      {/* ----------- Reference ----------- */}
      <FFormGroup name={'referenceNo'} label={intl.get('reference_no')} inline>
        <FInputGroup name={'referenceNo'} />
      </FFormGroup>
    </Stack>
  );
}

/**
 * Customer select field of credit note form.
 */
function CreditNoteCustomersSelect() {
  // Credit note form context.
  const { setFieldValue, values } = useFormikContext<CreditNoteFormValues>();
  const { customers } = useCreditNoteFormContext();
  const shouldUpdateDeps = useMemo(() => ({ items: customers }), [customers]);

  const updateEntries = useCustomerUpdateExRate();

  // Handles item change.
  const handleItemChange = (customer: { id: number; currencyCode: string }) => {
    setFieldValue('customerId', customer.id);
    setFieldValue('currencyCode', customer?.currencyCode);

    updateEntries(customer);
  };

  return (
    <FFormGroup
      name={'customerId'}
      label={intl.get('customer_name')}
      labelInfo={<FieldRequiredHint />}
      inline={true}
      fastField={true}
      shouldUpdate={customerNameFieldShouldUpdate}
      shouldUpdateDeps={shouldUpdateDeps}
    >
      <>
        <CustomersSelect
          name={'customerId'}
          items={customers}
          placeholder={<T id={'select_customer_account'} />}
          onItemChange={handleItemChange}
          popoverFill={true}
          allowCreate={true}
          fastField={true}
          shouldUpdate={customerNameFieldShouldUpdate}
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

const CustomerButtonLink = styled(CustomerDrawerLink)`
  font-size: 11px;
  margin-top: 6px;
`;
