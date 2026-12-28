import { Button, FormGroup, Intent, Position } from '@blueprintjs/core';
import { CalendarIcon } from '@blueprintjs/icons/next';
import { ar, enUS, es, sv } from 'date-fns/locale';
import {
  Form,
  Formik,
  FormikConfig,
  FormikHelpers,
  useFormikContext,
} from 'formik';
import moment from 'moment';
import { useMemo } from 'react';
import intl from 'react-intl-universal';
import * as Yup from 'yup';
import { FDateInput, FFormGroup, FSelect, Group, Stack } from '@/components';
import { useAppIntlContext } from '@/components/AppIntlProvider';
import { useDateInputFormatter } from '@/hooks';

const calendarLocales = { ar, en: enUS, es, sv };

export interface AccountTransactionsDateFilterFormValues {
  period: string;
  fromDate: string | Date | null;
  toDate: string | Date | null;
}

const defaultValues: AccountTransactionsDateFilterFormValues = {
  period: 'all_dates',
  fromDate: '',
  toDate: '',
};

/**
 * Resolves validation messages after the active locale has loaded.
 */
function getValidationSchema() {
  const date = Yup.date()
    .nullable()
    .typeError(intl.get('cash_flow.filters.invalid_date'))
    .required(intl.get('required'));
  const rangeError = intl.get('cash_flow.filters.date_order');

  return Yup.object({
    fromDate: date.max(Yup.ref('toDate'), rangeError),
    toDate: date.min(Yup.ref('fromDate'), rangeError),
  });
}

interface UncategorizedTransactionsDateFilterProps {
  initialValues?: Partial<AccountTransactionsDateFilterFormValues>;
  onSubmit?: FormikConfig<AccountTransactionsDateFilterFormValues>['onSubmit'];
}

interface DatePeriodOption {
  text: string;
  value: string;
}

/**
 * Renders the localized transaction date range form.
 */
export function AccountTransactionsDateFilterForm({
  initialValues = {},
  onSubmit,
}: UncategorizedTransactionsDateFilterProps) {
  const { currentLocale, direction } = useAppIntlContext();
  const dateInputProps = {
    ...useDateInputFormatter(),
    locale:
      calendarLocales[currentLocale as keyof typeof calendarLocales] ?? enUS,
    dayPickerProps: { dir: direction },
    invalidDateMessage: intl.get('cash_flow.filters.invalid_date'),
    outOfRangeMessage: intl.get('cash_flow.filters.out_of_range'),
  };

  const handleSubmit = (
    values: AccountTransactionsDateFilterFormValues,
    bag: FormikHelpers<AccountTransactionsDateFilterFormValues>,
  ) => {
    return onSubmit && onSubmit(values, bag);
  };

  const formInitialValues: AccountTransactionsDateFilterFormValues = {
    ...defaultValues,
    ...initialValues,
  };

  return (
    <Formik
      initialValues={formInitialValues}
      onSubmit={handleSubmit}
      validationSchema={getValidationSchema}
    >
      <Form>
        <Stack spacing={15}>
          <Group spacing={10}>
            <AccountTransactionDatePeriodField />

            <FFormGroup
              name={'fromDate'}
              label={intl.get('from_date')}
              style={{ marginBottom: 0, flex: '1' }}
            >
              <FDateInput
                name={'fromDate'}
                popoverProps={{ position: Position.BOTTOM, minimal: true }}
                {...dateInputProps}
                inputProps={{
                  fill: true,
                  leftElement: <CalendarIcon />,
                }}
              />
            </FFormGroup>

            <FormGroup
              label={intl.get('to_date')}
              style={{ marginBottom: 0, flex: '1' }}
            >
              <FDateInput
                name={'toDate'}
                popoverProps={{ position: Position.BOTTOM, minimal: true }}
                {...dateInputProps}
                inputProps={{
                  fill: true,
                  leftElement: <CalendarIcon />,
                }}
              />
            </FormGroup>
          </Group>

          <AccountTransactionsDateFilterFooter />
        </Stack>
      </Form>
    </Formik>
  );
}

/**
 * Renders the actions for applying and clearing the date filter.
 */
function AccountTransactionsDateFilterFooter() {
  const { submitForm, setValues } =
    useFormikContext<AccountTransactionsDateFilterFormValues>();

  const handleFilterBtnClick = () => {
    submitForm();
  };
  const handleClearBtnClick = () => {
    setValues({
      ...defaultValues,
    });
    submitForm();
  };

  return (
    <Group spacing={10}>
      <Button
        small
        intent={Intent.PRIMARY}
        onClick={handleFilterBtnClick}
        style={{ minWidth: 75 }}
      >
        {intl.get('filter')}
      </Button>

      <Button
        intent={Intent.DANGER}
        small
        onClick={handleClearBtnClick}
        minimal
      >
        {intl.get('clear')}
      </Button>
    </Group>
  );
}

/**
 * Memoizes the translated date presets until the active locale changes.
 */
function useDatePeriodOptions() {
  const { currentLocale } = useAppIntlContext();

  return useMemo<DatePeriodOption[]>(
    /**
     * Builds the options in display order.
     */
    () => [
      { text: intl.get('report.all_dates'), value: 'all_dates' },
      { text: intl.get('cash_flow.filters.custom'), value: 'custom' },
      { text: intl.get('today'), value: 'today' },
      { text: intl.get('homepage.date_range.yesterday'), value: 'yesterday' },
      { text: intl.get('this_week'), value: 'this_week' },
      { text: intl.get('this_year'), value: 'this_year' },
      { text: intl.get('this_month'), value: 'this_month' },
      { text: intl.get('last_week'), value: 'last_week' },
      { text: intl.get('last_year'), value: 'last_year' },
      { text: intl.get('last_month'), value: 'last_month' },
    ],
    // intl.get reads the current locale implicitly.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [currentLocale],
  );
}

/**
 * Lists predefined date ranges in the active language.
 */
function AccountTransactionDatePeriodField() {
  const { setFieldValue } =
    useFormikContext<AccountTransactionsDateFilterFormValues>();
  const periodOptions = useDatePeriodOptions();

  const handleItemChange = (item: DatePeriodOption) => {
    const { fromDate, toDate } = getDateRangePeriod(item.value);

    setFieldValue('fromDate', fromDate);
    setFieldValue('toDate', toDate);
    setFieldValue('period', item.value);
  };

  return (
    <FFormGroup
      name={'period'}
      label={intl.get('date')}
      style={{ marginBottom: 0, flex: '0 28%' }}
    >
      <FSelect
        name={'period'}
        items={periodOptions}
        onItemSelect={handleItemChange}
        popoverProps={{ captureDismiss: true }}
      />
    </FFormGroup>
  );
}

/**
 * Calculates the dates for the selected preset.
 */
const getDateRangePeriod = (
  period: string,
): { fromDate: Date | null; toDate: Date | null } => {
  switch (period) {
    case 'today':
      return {
        fromDate: moment().startOf('day').toDate(),
        toDate: moment().endOf('day').toDate(),
      };
    case 'yesterday':
      return {
        fromDate: moment().subtract(1, 'days').startOf('day').toDate(),
        toDate: moment().subtract(1, 'days').endOf('day').toDate(),
      };
    case 'this_week':
      return {
        fromDate: moment().startOf('week').toDate(),
        toDate: moment().endOf('week').toDate(),
      };
    case 'this_month':
      return {
        fromDate: moment().startOf('month').toDate(),
        toDate: moment().endOf('month').toDate(),
      };
    case 'this_year':
      return {
        fromDate: moment().startOf('year').toDate(),
        toDate: moment().endOf('year').toDate(),
      };
    case 'last_week':
      return {
        fromDate: moment().subtract(1, 'weeks').startOf('week').toDate(),
        toDate: moment().subtract(1, 'weeks').endOf('week').toDate(),
      };
    case 'last_month':
      return {
        fromDate: moment().subtract(1, 'months').startOf('month').toDate(),
        toDate: moment().subtract(1, 'months').endOf('month').toDate(),
      };
    case 'last_year':
      return {
        fromDate: moment().subtract(1, 'years').startOf('year').toDate(),
        toDate: moment().subtract(1, 'years').endOf('year').toDate(),
      };
    case 'all_dates':
    case 'custom':
    default:
      return { fromDate: null, toDate: null };
  }
};
