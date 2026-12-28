import {
  DateInput as BlueprintDateInput,
  DateInputMigrationUtils,
  type DateInputProps,
} from '@blueprintjs/datetime';
import { enUS } from 'date-fns/locale';
import React from 'react';
import {
  DATE_INPUT_MAX_DATE,
  DATE_INPUT_MIN_DATE,
} from '@/constants/dateInput';

type DateValueProps = Omit<DateInputProps, 'value' | 'onChange'> & {
  value: Date | null;
  onChange: (date: Date | null, isUserChange: boolean) => void;
};

/**
 * Bridge controls which edit Date objects to Blueprint's ISO value API.
 */
export function DateInput({ value, onChange, ...props }: DateValueProps) {
  return (
    <BlueprintDateInput
      locale={enUS}
      {...props}
      minDate={props.minDate ?? DATE_INPUT_MIN_DATE}
      maxDate={props.maxDate ?? DATE_INPUT_MAX_DATE}
      value={DateInputMigrationUtils.valueAdapter(value, props.timePrecision)}
      onChange={DateInputMigrationUtils.onChangeAdapter(onChange)}
    />
  );
}
