import { Position } from '@blueprintjs/core';
import { CalendarIcon } from '@blueprintjs/icons/next';
import { css } from '@emotion/css';
import { useTheme } from '@emotion/react';
import { Theme } from '@xstyled/emotion';
import { useFormikContext } from 'formik';
import { useMemo } from 'react';
import intl from 'react-intl-universal';
import styled from 'styled-components';
import { EstimateExchangeRateInputField } from './components';
import { EstimateFormEstimateNumberField } from './EstimateFormEstimateNumberField';
import { useEstimateFormContext } from './EstimateFormProvider';
import { customersFieldShouldUpdate } from './utils';
import type { EstimateFormValues } from './utils';
import {
  FFormGroup,
  FormattedMessage as T,
  FieldRequiredHint,
  CustomerDrawerLink,
  CustomersSelect,
  FInputGroup,
  Stack,
  FDateInput,
} from '@/components';
import { useCustomerUpdateExRate } from '@/containers/Entries/withExRateItemEntriesPriceRecalc';
import { useDateInputFormatter } from '@/hooks';

const getEstimateFieldsStyle = (theme: Theme) => css`
  .${theme.bpPrefix}-form-group {
    margin-bottom: 0;

    &.${theme.bpPrefix}-inline {
      max-width: 470px;
    }
    .${theme.bpPrefix}-label {
      min-width: 160px;
      font-weight: 500;
    }
    .${theme.bpPrefix}-form-content {
      width: 100%;
    }
  }
`;

type Customer = { id: number; currencyCode: string };

/**
 * Estimate form header.
 */
export function EstimateFormHeader() {
  const theme = useTheme();
  const styleClassName = getEstimateFieldsStyle(theme);
  const dateInputFormatter = useDateInputFormatter();

  return (
    <Stack spacing={18} flex={1} className={styleClassName}>
      {/* ----------- Customer name ----------- */}
      <EstimateFormCustomerSelect />

      {/* ----------- Exchange Rate ----------- */}
      <EstimateExchangeRateInputField />

      {/* ----------- Estimate Date ----------- */}
      <FFormGroup
        name={'estimateDate'}
        label={intl.get('estimate_date')}
        labelInfo={<FieldRequiredHint />}
        inline
        fastField
      >
        <FDateInput
          name={'estimateDate'}
          {...dateInputFormatter}
          popoverProps={{ position: Position.BOTTOM_LEFT, minimal: true }}
          inputProps={{
            leftIcon: <CalendarIcon />,
            fill: true,
            inputClassName: 'estimate-date-input',
          }}
          fill
          fastField
        />
      </FFormGroup>

      {/* ----------- Expiration date ----------- */}
      <FFormGroup
        name={'expirationDate'}
        label={intl.get('expiration_date')}
        inline
        fastField
      >
        <FDateInput
          name={'expirationDate'}
          {...dateInputFormatter}
          popoverProps={{ position: Position.BOTTOM_LEFT, minimal: true }}
          inputProps={{
            leftIcon: <CalendarIcon />,
            fill: true,
            inputClassName: 'estimate-expiration-date-input',
          }}
          fill
          fastField
        />
      </FFormGroup>

      {/* ----------- Estimate number ----------- */}
      <EstimateFormEstimateNumberField />

      {/* ----------- Reference ----------- */}
      <FFormGroup name={'reference'} label={intl.get('reference')} inline>
        <FInputGroup
          name={'reference'}
          data-testId="estimate-reference-input"
        />
      </FFormGroup>
    </Stack>
  );
}

/**
 * Customer select field of estimate form.
 * @returns {React.ReactNode}
 */
function EstimateFormCustomerSelect() {
  const { setFieldValue, values } = useFormikContext<EstimateFormValues>();
  const { customers } = useEstimateFormContext();
  const shouldUpdateDeps = useMemo(() => ({ items: customers }), [customers]);

  const updateEntries = useCustomerUpdateExRate();

  // Handles the customer item change.
  const handleItemChange = (customer: Customer) => {
    setFieldValue('customerId', customer.id);
    setFieldValue('currencyCode', customer?.currencyCode);

    updateEntries(customer);
  };

  return (
    <FFormGroup
      name={'customerId'}
      label={intl.get('customer_name')}
      inline={true}
      labelInfo={<FieldRequiredHint />}
      fastField={true}
      shouldUpdate={customersFieldShouldUpdate}
      shouldUpdateDeps={shouldUpdateDeps}
    >
      <>
        <CustomersSelect
          name={'customerId'}
          items={customers}
          placeholder={<T id={'select_customer_account'} />}
          onItemChange={handleItemChange}
          allowCreate={true}
          fastField={true}
          shouldUpdate={customersFieldShouldUpdate}
          shouldUpdateDeps={shouldUpdateDeps}
          buttonProps={{ 'data-testId': 'estimate-customer-select' }}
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
