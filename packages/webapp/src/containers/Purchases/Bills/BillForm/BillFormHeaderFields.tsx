import { Position } from '@blueprintjs/core';
import { CalendarIcon } from '@blueprintjs/icons/next';
import { css } from '@emotion/css';
import { useTheme } from '@emotion/react';
import { Theme } from '@xstyled/emotion';
import classNames from 'classnames';
import { useFormikContext } from 'formik';
import * as FF from 'fp-ts/function';
import React, { useMemo } from 'react';
import intl from 'react-intl-universal';
import styled from 'styled-components';
import { useBillFormContext } from './BillFormProvider';
import { BillExchangeRateInputField } from './components';
import { vendorsFieldShouldUpdate, type BillFormValues } from './utils';
import { Stack, FormattedMessage as T } from '@/components';
import {
  FFormGroup,
  FieldRequiredHint,
  VendorDrawerLink,
  VendorsSelect,
  FDateInput,
  FInputGroup,
} from '@/components';
import { CLASSES } from '@/constants/classes';
import { withDialogActions } from '@/containers/Dialog/withDialogActions';
import { useDateInputFormatter } from '@/hooks';

const getBillFieldsStyle = (theme: Theme) => css`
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
 * Renders the bill form header.
 */
function BillFormHeader() {
  const theme = useTheme();
  const billFieldsClassName = getBillFieldsStyle(theme);
  const dateInputFormatter = useDateInputFormatter();

  return (
    <Stack spacing={18} flex={1} className={billFieldsClassName}>
      {/* ------- Vendor name ------ */}
      <BillFormVendorField />

      {/* ----------- Exchange rate ----------- */}
      <BillExchangeRateInputField
        formGroupProps={{ label: ' ', inline: true }}
      />

      {/* ------- Bill date ------- */}
      <FFormGroup
        name={'billDate'}
        label={intl.get('bill_date')}
        inline
        labelInfo={<FieldRequiredHint />}
        className={classNames(CLASSES.FILL)}
        fastField
      >
        <FDateInput
          name={'billDate'}
          {...dateInputFormatter}
          popoverProps={{ position: Position.BOTTOM, minimal: true }}
          inputProps={{ leftIcon: <CalendarIcon /> }}
          fill
          fastField
        />
      </FFormGroup>

      {/* ------- Due date ------- */}
      <FFormGroup
        name={'dueDate'}
        label={intl.get('due_date')}
        inline
        fastField
      >
        <FDateInput
          name={'dueDate'}
          {...dateInputFormatter}
          popoverProps={{ position: Position.BOTTOM, minimal: true }}
          inputProps={{
            leftIcon: <CalendarIcon />,
          }}
          fill
          fastField
        />
      </FFormGroup>

      {/* ------- Bill number ------- */}
      <FFormGroup
        name={'billNumber'}
        label={intl.get('bill_number')}
        inline
        fastField
      >
        <FInputGroup name={'billNumber'} />
      </FFormGroup>

      {/* ------- Reference ------- */}
      <FFormGroup
        name={'referenceNo'}
        label={intl.get('reference')}
        inline={true}
        fastField
      >
        <FInputGroup name={'referenceNo'} />
      </FFormGroup>
    </Stack>
  );
}

type VendorOption = { id: number; currencyCode?: string };

/**
 * Vendor select field of bill form.
 * @returns {JSX.Element}
 */
function BillFormVendorField() {
  const { values, setFieldValue } = useFormikContext<BillFormValues>();
  // The bill form context supplies the refreshed vendor list.
  const { vendors } = useBillFormContext();
  const shouldUpdateDeps = useMemo(() => ({ items: vendors }), [vendors]);

  return (
    <FFormGroup
      name={'vendorId'}
      label={intl.get('vendor_name')}
      inline={true}
      labelInfo={<FieldRequiredHint />}
      fastField={true}
      shouldUpdate={vendorsFieldShouldUpdate}
      shouldUpdateDeps={shouldUpdateDeps}
    >
      <>
        <VendorsSelect
          name={'vendorId'}
          items={vendors}
          placeholder={<T id={'select_vender_account'} />}
          onItemChange={(contact: VendorOption) => {
            setFieldValue('vendorId', contact.id);
            setFieldValue('currencyCode', contact?.currencyCode);
          }}
          allowCreate={true}
          fastField={true}
          shouldUpdate={vendorsFieldShouldUpdate}
          shouldUpdateDeps={shouldUpdateDeps}
          buttonProps={{ 'data-testId': 'bill-vendor-select' }}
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

export const BillFormHeaderFields = FF.pipe(BillFormHeader, withDialogActions);

const VendorButtonLink = styled(VendorDrawerLink)`
  font-size: 11px;
  margin-top: 6px;
`;
