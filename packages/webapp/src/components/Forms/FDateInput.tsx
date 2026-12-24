import {
  DateInput,
  type DateInputProps,
} from '@blueprintjs-formik/datetime-v6';
import { enUS } from 'date-fns/locale';
import React from 'react';
import {
  DATE_INPUT_MAX_DATE,
  DATE_INPUT_MIN_DATE,
} from '@/constants/dateInput';

export function FDateInput(props: DateInputProps) {
  return (
    <DateInput
      locale={enUS}
      {...props}
      minDate={props.minDate ?? DATE_INPUT_MIN_DATE}
      maxDate={props.maxDate ?? DATE_INPUT_MAX_DATE}
    />
  );
}
