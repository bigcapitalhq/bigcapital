import {
  Button,
  Callout,
  FormGroup,
  HTMLSelect,
  Tab,
  Tabs,
} from '@blueprintjs/core';
import { Form, Formik } from 'formik';
import intl from 'react-intl-universal';
import { FinancialStatementDateRange } from '../FinancialStatementDateRange';
import { FinancialStatementHeader } from '../FinancialStatementHeader';
import { formatReportDate } from '../utils/formatReportDate';
import type {
  ExpenseDetailsReportQuery,
  ExpenseDetailsTableResponse,
} from '@bigcapital/sdk-ts';
import { Col, FormattedMessage as T, Row } from '@/components';

interface FilterFormValues {
  dateRange?: string;
  fromDate: string | Date | null;
  toDate: string | Date | null;
  transactionType: string;
}

interface ExpenseDetailsFiltersProps {
  query: ExpenseDetailsReportQuery;
  transactionTypes: ExpenseDetailsTableResponse['transactionTypes'];
  isOpen: boolean;
  onApply: (query: ExpenseDetailsReportQuery & { dateRange?: string }) => void;
  onClose: () => void;
}

export function ExpenseDetailsFilters({
  query,
  transactionTypes,
  isOpen,
  onApply,
  onClose,
}: ExpenseDetailsFiltersProps) {
  return (
    <FinancialStatementHeader isOpen={isOpen} drawerProps={{ onClose }}>
      <Formik<FilterFormValues>
        initialValues={{
          fromDate: query.fromDate ?? '',
          toDate: query.toDate ?? '',
          transactionType: query.transactionType ?? '',
        }}
        enableReinitialize
        validateOnMount
        validate={({ fromDate, toDate }) => {
          if (
            fromDate &&
            toDate &&
            formatReportDate(fromDate) > formatReportDate(toDate)
          ) {
            return { toDate: intl.get('report.invalid_range') };
          }
          return {};
        }}
        onSubmit={(
          { fromDate, toDate, transactionType, dateRange },
          { setSubmitting },
        ) => {
          onApply({
            dateRange,
            fromDate: formatReportDate(fromDate),
            toDate: formatReportDate(toDate),
            transactionType,
          });
          setSubmitting(false);
        }}
      >
        {({ values, errors, handleChange, isValid, resetForm }) => (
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
                    <Row>
                      <Col xs={4}>
                        <FormGroup
                          label={intl.get('transaction_type')}
                          labelFor="expense-transaction-type"
                        >
                          <HTMLSelect
                            id="expense-transaction-type"
                            name="transactionType"
                            value={values.transactionType}
                            onChange={handleChange}
                            fill
                          >
                            <option value="">
                              {intl.get('report.expense_details.all_types')}
                            </option>
                            {values.transactionType &&
                              !transactionTypes.some(
                                ({ value }) => value === values.transactionType,
                              ) && (
                                <option value={values.transactionType}>
                                  {values.transactionType}
                                </option>
                              )}
                            {transactionTypes.map(({ value, label }) => (
                              <option key={value} value={value}>
                                {label}
                              </option>
                            ))}
                          </HTMLSelect>
                        </FormGroup>
                      </Col>
                    </Row>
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
              <Button
                minimal
                type="button"
                onClick={() => {
                  resetForm();
                  onClose();
                }}
              >
                <T id="cancel" />
              </Button>
            </div>
          </Form>
        )}
      </Formik>
    </FinancialStatementHeader>
  );
}
