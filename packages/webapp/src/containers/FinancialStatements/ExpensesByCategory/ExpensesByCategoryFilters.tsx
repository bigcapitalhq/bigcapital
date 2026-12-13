import { Button, Callout, Tab, Tabs } from '@blueprintjs/core';
import { Form, Formik } from 'formik';
import moment from 'moment';
import intl from 'react-intl-universal';
import { FinancialStatementDateRange } from '../FinancialStatementDateRange';
import { FinancialStatementHeader } from '../FinancialStatementHeader';
import { FormattedMessage as T } from '@/components';

interface DateFilters {
  fromDate: string;
  toDate: string;
}

interface FilterProps {
  isOpen: boolean;
  filters: DateFilters;
  onApply: (filters: DateFilters) => void;
  onClose: () => void;
}

type DateInput = string | Date | null;

const formatDate = (date: DateInput) =>
  date ? moment(date).locale('en').format('YYYY-MM-DD') : '';

export function ExpensesByCategoryFilters({
  filters,
  isOpen,
  onApply,
  onClose,
}: FilterProps) {
  return (
    <FinancialStatementHeader isOpen={isOpen} drawerProps={{ onClose }}>
      <Formik<{ fromDate: DateInput; toDate: DateInput }>
        initialValues={filters}
        enableReinitialize
        validateOnMount
        validate={({ fromDate, toDate }) =>
          fromDate && toDate && formatDate(fromDate) > formatDate(toDate)
            ? { toDate: intl.get('report.invalid_range') }
            : {}
        }
        onSubmit={({ fromDate, toDate }, { setSubmitting }) => {
          onApply({
            fromDate: formatDate(fromDate),
            toDate: formatDate(toDate),
          });
          setSubmitting(false);
        }}
      >
        {({ errors, isValid }) => (
          <Form>
            <Tabs vertical>
              <Tab
                id="general"
                title={<T id="general" />}
                panel={
                  <>
                    <FinancialStatementDateRange
                      allDatesLabel={intl.get('report.all_dates')}
                    />
                    {errors.toDate && (
                      <Callout intent="danger" role="alert">
                        {errors.toDate}
                      </Callout>
                    )}
                  </>
                }
              />
            </Tabs>
            <div className="financial-header-drawer__footer">
              <Button
                className="mr1"
                intent="primary"
                type="submit"
                disabled={!isValid}
              >
                <T id="calculate_report" />
              </Button>
              <Button minimal type="button" onClick={onClose}>
                <T id="cancel" />
              </Button>
            </div>
          </Form>
        )}
      </Formik>
    </FinancialStatementHeader>
  );
}
