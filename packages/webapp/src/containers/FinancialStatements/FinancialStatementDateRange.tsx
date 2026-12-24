import { HTMLSelect, FormGroup, Position } from '@blueprintjs/core';
import { useFormikContext } from 'formik';
import moment from 'moment';
import React, { useMemo } from 'react';
import intl from 'react-intl-universal';
import { dateRangeOptions } from './constants';
import { resolveDateRange } from './dateRange';
import { Row, Col, Hint, FDateInput, FFormGroup } from '@/components';
import { useDateInputFormatter } from '@/hooks';
import { parseDateRangeQuery } from '@/utils';

const FINANCIAL_REPORT_MAX_DATE = moment().add(5, 'years').toDate();

interface FinancialStatementDateRangeProps {
  allDatesLabel?: string;
}

interface ReportDateRangeValues {
  dateRange?: string;
  fromDate: Date | string | null;
  toDate: Date | string | null;
}

export function FinancialStatementDateRange({
  allDatesLabel,
}: FinancialStatementDateRangeProps) {
  const { values, setValues } = useFormikContext<ReportDateRangeValues>();

  const selectedDateRange = useMemo(() => {
    if (
      allDatesLabel &&
      !values.fromDate &&
      !values.toDate &&
      values.dateRange !== 'custom'
    ) {
      return 'all_dates';
    }
    return resolveDateRange(values.dateRange, values.fromDate, values.toDate);
  }, [allDatesLabel, values.dateRange, values.fromDate, values.toDate]);

  const options = allDatesLabel
    ? [{ value: 'all_dates', label: allDatesLabel }, ...dateRangeOptions]
    : dateRangeOptions;

  return (
    <>
      <Row>
        <Col xs={4}>
          <FormGroup
            label={intl.get('report_date_range')}
            labelFor="report-date-range"
            labelInfo={<Hint />}
          >
            <HTMLSelect
              id="report-date-range"
              fill={true}
              options={options}
              value={selectedDateRange}
              onChange={(e) => {
                const newValue = e.target.value;

                if (newValue === 'custom') {
                  setValues({ ...values, dateRange: newValue });
                } else if (newValue === 'all_dates') {
                  setValues({
                    ...values,
                    dateRange: newValue,
                    fromDate: '',
                    toDate: '',
                  });
                } else {
                  const range = parseDateRangeQuery(newValue);
                  setValues({
                    ...values,
                    dateRange: newValue,
                    fromDate: moment(range.fromDate).toDate(),
                    toDate: moment(range.toDate).toDate(),
                  });
                }
              }}
            />
          </FormGroup>
        </Col>
      </Row>

      <FinancialStatementDateFields
        canClearSelection={Boolean(allDatesLabel)}
      />
    </>
  );
}

interface FinancialStatementDateFieldsProps {
  canClearSelection?: boolean;
  dateBounds?: { minDate: Date; maxDate: Date };
  disabled?: boolean;
}

export function FinancialStatementDateFields({
  canClearSelection = false,
  dateBounds,
  disabled,
}: FinancialStatementDateFieldsProps) {
  const formatter = useDateInputFormatter();
  const parseDate = (value: string): Date => {
    const date = formatter.parseDate(value);
    // Blueprint's Enter handler uses the parser before applying the date.
    if (
      dateBounds &&
      (date < dateBounds.minDate || date > dateBounds.maxDate)
    ) {
      return new Date(NaN);
    }
    return date;
  };
  const dateInputProps = {
    ...formatter,
    parseDate,
    canClearSelection,
    disabled,
    minDate: dateBounds?.minDate,
    maxDate: dateBounds?.maxDate ?? FINANCIAL_REPORT_MAX_DATE,
    fill: true,
  };

  return (
    <Row>
      <Col xs={4}>
        <FFormGroup
          name={'fromDate'}
          label={intl.get('from_date')}
          labelInfo={<Hint />}
          fastField={!dateBounds && !disabled}
        >
          <FDateInput
            name={'fromDate'}
            {...dateInputProps}
            popoverProps={{ minimal: true, position: Position.BOTTOM_LEFT }}
          />
        </FFormGroup>
      </Col>

      <Col xs={4}>
        <FFormGroup
          name={'toDate'}
          label={intl.get('to_date')}
          labelInfo={<Hint />}
          fastField={!dateBounds && !disabled}
        >
          <FDateInput
            name={'toDate'}
            {...dateInputProps}
            popoverProps={{ minimal: true, position: Position.BOTTOM }}
          />
        </FFormGroup>
      </Col>
    </Row>
  );
}
