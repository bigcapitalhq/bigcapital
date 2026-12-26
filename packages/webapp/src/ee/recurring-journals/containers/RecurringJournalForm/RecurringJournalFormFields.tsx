import { Position, SegmentedControl } from '@blueprintjs/core';
import { CalendarIcon } from '@blueprintjs/icons/next';
import { useTheme } from '@emotion/react';
import { useFormikContext } from 'formik';
import React from 'react';
import intl from 'react-intl-universal';
import { useRecurringJournalFormContext } from './RecurringJournalFormProvider';
import type { RecurringJournalFormValues } from './utils';
import {
  FDateInput,
  FFormGroup,
  FInputGroup,
  FSelect,
  FieldRequiredHint,
  Hint,
  Stack,
} from '@/components';
import { JournalExchangeRateInputField } from '@/containers/Accounting/MakeJournal/components';
import { getMakeJournalFieldsStyle } from '@/containers/Accounting/MakeJournal/fieldsStyle';
import { useDateInputFormatter } from '@/hooks';

const FREQUENCY_OPTIONS = [
  { key: 'day', label: intl.get('recurring_journal.frequency.day') },
  { key: 'week', label: intl.get('recurring_journal.frequency.week') },
  { key: 'month', label: intl.get('recurring_journal.frequency.month') },
  { key: 'year', label: intl.get('recurring_journal.frequency.year') },
];

export function RecurringJournalFormFields() {
  const dateInputFormatter = useDateInputFormatter();
  const { currencies } = useRecurringJournalFormContext();
  const form = useFormikContext<RecurringJournalFormValues>();
  const theme = useTheme();
  const fieldsClassName = getMakeJournalFieldsStyle(theme);

  return (
    <Stack spacing={18} flex={1} className={fieldsClassName}>
      <FFormGroup
        name={'profileName'}
        label={intl.get('recurring_journal.field.profile_name')}
        labelInfo={<FieldRequiredHint />}
        inline
        fastField
      >
        <FInputGroup
          name={'profileName'}
          data-testId="recurring-journal-profile-name"
          fill
        />
      </FFormGroup>

      <FFormGroup
        name={'startDate'}
        label={intl.get('recurring_journal.field.start_date')}
        labelInfo={<FieldRequiredHint />}
        inline
        fastField
      >
        <FDateInput
          name={'startDate'}
          {...dateInputFormatter}
          popoverProps={{
            position: Position.BOTTOM_LEFT,
            minimal: true,
          }}
          inputProps={{
            leftIcon: <CalendarIcon />,
          }}
          fill
          fastField
        />
      </FFormGroup>

      <FFormGroup
        name={'endDate'}
        label={intl.get('recurring_journal.field.end_date')}
        inline
        fastField
      >
        <FDateInput
          name={'endDate'}
          {...dateInputFormatter}
          canClearSelection={true}
          popoverProps={{
            position: Position.BOTTOM_LEFT,
            minimal: true,
          }}
          inputProps={{
            leftIcon: <CalendarIcon />,
          }}
          fill
          fastField
        />
      </FFormGroup>

      <FFormGroup
        name={'reference'}
        label={intl.get('reference')}
        labelInfo={
          <Hint
            content={intl.get('journal_reference_hint')}
            position={Position.RIGHT}
          />
        }
        inline
        fastField
      >
        <FInputGroup name={'reference'} fill />
      </FFormGroup>

      <FFormGroup
        name={'repeatInterval'}
        label={intl.get('recurring_journal.field.repeat_every')}
        labelInfo={<FieldRequiredHint />}
        inline
        fastField
      >
        <div style={{ display: 'flex', gap: 10, width: '100%' }}>
          <FInputGroup
            name={'repeatInterval'}
            type="number"
            min={1}
            style={{ maxWidth: 90 }}
          />
          <FSelect
            name={'frequency'}
            items={FREQUENCY_OPTIONS}
            valueAccessor={'key'}
            textAccessor={'label'}
            popoverProps={{ minimal: true }}
          />
        </div>
      </FFormGroup>

      <FFormGroup
        name={'maxOccurrences'}
        label={intl.get('recurring_journal.field.max_occurrences')}
        inline
        fastField
      >
        <FInputGroup
          name={'maxOccurrences'}
          type="number"
          min={1}
          placeholder={intl.get('recurring_journal.field.unlimited')}
          fill
        />
      </FFormGroup>

      <FFormGroup
        name={'journalType'}
        label={intl.get('journal_type')}
        inline
        fastField
      >
        <FInputGroup name={'journalType'} fill />
      </FFormGroup>

      <FFormGroup
        name={'basis'}
        label={intl.get('accounting_basis_')}
        labelInfo={
          <Hint
            content={intl.get('accounting_basis_hint')}
            position={Position.RIGHT}
          />
        }
        inline
      >
        <SegmentedControl
          inline
          size="small"
          aria-label={intl.get('accounting_basis_')}
          value={form.values.basis || 'general'}
          onValueChange={(value) => {
            form.setFieldValue('basis', value === 'general' ? '' : value);
          }}
          options={[
            { label: intl.get('general'), value: 'general' },
            { label: intl.get('accrual'), value: 'accrual' },
            { label: intl.get('cash'), value: 'cash' },
          ]}
        />
      </FFormGroup>

      <FFormGroup
        name={'currencyCode'}
        label={intl.get('currency')}
        inline
        fastField
      >
        <FSelect
          name={'currencyCode'}
          items={currencies}
          onItemChange={(currencyItem: Record<string, unknown>) => {
            form.setFieldValue('currencyCode', currencyItem.currencyCode);
            form.setFieldValue('exchangeRate', '');
          }}
          popoverProps={{
            inline: true,
            minimal: true,
            captureDismiss: true,
          }}
          valueAccessor={'currencyCode'}
          labelAccessor={'currencyName'}
          textAccessor={'currencyCode'}
          fastField
        />
      </FFormGroup>

      {/* ----------- Exchange rate ----------- */}
      <JournalExchangeRateInputField
        name={'exchangeRate'}
        formGroupProps={{ label: ' ', inline: true }}
      />
    </Stack>
  );
}
