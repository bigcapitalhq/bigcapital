import { Button, NonIdealState } from '@blueprintjs/core';
import { useState } from 'react';
import intl from 'react-intl-universal';
import { useHistory, useLocation } from 'react-router-dom';
import styled from 'styled-components';
import { FinancialLoadingBar } from '../FinancialLoadingBar';
import {
  FinancialReportBody,
  FinancialReportPage,
} from '../FinancialReportPage';
import { ReportActions } from '../ReportActions';
import { TransactionDetailDrawers } from '../TransactionDetailDrawers';
import { ExpenseDetailsFilters } from './ExpenseDetailsFilters';
import { ExpenseDetailsTable } from './ExpenseDetailsTable';
import type { ExpenseDetailsReportQuery } from '@bigcapital/sdk-ts';
import {
  DashboardActionsBar,
  DashboardPageContent,
  FinancialSheet,
  FinancialSheetSkeleton,
  FinancialStatement,
  FormattedMessage as T,
} from '@/components';
import { AbilitySubject, ReportsAction } from '@/constants/abilityOption';
import { useAbilityContext } from '@/hooks';
import {
  useExpenseDetails,
  useExpenseDetailsExport,
} from '@/hooks/query/FinancialReports/use-expense-details';

export function ExpenseDetails() {
  const ability = useAbilityContext();
  if (!ability.can(ReportsAction.READ_EXPENSE_DETAILS, AbilitySubject.Report)) {
    return (
      <DashboardPageContent>
        <NonIdealState title={intl.get('report.expense_details.no_access')} />
      </DashboardPageContent>
    );
  }
  return <ExpenseDetailsReport />;
}

function ExpenseDetailsReport() {
  const [isFilterOpen, setIsFilterOpen] = useState(false);
  const { search } = useLocation();
  const history = useHistory();
  const params = new URLSearchParams(search);
  const query: ExpenseDetailsReportQuery = {
    fromDate: params.get('fromDate') || undefined,
    toDate: params.get('toDate') || undefined,
    transactionType: params.get('transactionType') || undefined,
  };
  const { data, isFetching, isPending, isPlaceholderData, isError, refetch } =
    useExpenseDetails(query);
  const exportActions = useExpenseDetailsExport(query);
  const typeLabel =
    data?.transactionTypes.find(({ value }) => value === query.transactionType)
      ?.label ?? query.transactionType;
  const dateText = [data?.meta.formattedDateRange, typeLabel]
    .filter(Boolean)
    .join(' · ');

  const applyFilters = (filters: ExpenseDetailsReportQuery) => {
    const next = new URLSearchParams();
    const reportId = params.get('customReportId');
    if (reportId) next.set('customReportId', reportId);
    for (const [key, value] of Object.entries(filters)) {
      if (value) next.set(key, value);
    }
    if (next.toString() === params.toString()) {
      void refetch();
    } else {
      history.push({ search: next.toString() });
    }
    setIsFilterOpen(false);
  };

  return (
    <FinancialReportPage name="expense-details">
      <DashboardActionsBar>
        <ReportActions
          reportSettings={query}
          isFilterOpen={isFilterOpen}
          onToggleFilter={() => setIsFilterOpen((open) => !open)}
          onRecalculate={() => refetch()}
          exportActions={exportActions}
          disableExport={!data || isPlaceholderData || isError}
        />
      </DashboardActionsBar>
      <DashboardPageContent>
        <FinancialStatement>
          <ExpenseDetailsFilters
            query={query}
            transactionTypes={data?.transactionTypes ?? []}
            isOpen={isFilterOpen}
            onClose={() => setIsFilterOpen(false)}
            onApply={applyFilters}
          />
          {isFetching && <FinancialLoadingBar />}
          <FinancialReportBody>
            {isPending || isPlaceholderData ? (
              <FinancialSheetSkeleton fullWidth />
            ) : (
              <ExpenseSheet
                companyName={data?.meta.organizationName}
                sheetType={
                  data?.meta.sheetName ??
                  intl.get('report.expense_details.title')
                }
                dateText={dateText}
                fullWidth
              >
                {isError ? (
                  <NonIdealState
                    title={intl.get('report.expense_details.load_error')}
                    action={
                      <Button onClick={() => refetch()}>
                        <T id="report.retry" />
                      </Button>
                    }
                  />
                ) : (
                  <ExpenseDetailsTable table={data.table} />
                )}
              </ExpenseSheet>
            )}
          </FinancialReportBody>
        </FinancialStatement>
      </DashboardPageContent>
      <TransactionDetailDrawers />
    </FinancialReportPage>
  );
}

const ExpenseSheet = styled(FinancialSheet)`
  min-width: 0;
`;
