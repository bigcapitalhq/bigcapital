import {
  Button,
  NavbarDivider,
  NavbarGroup,
  NonIdealState,
} from '@blueprintjs/core';
import moment from 'moment';
import { useState } from 'react';
import intl from 'react-intl-universal';
import { useHistory, useLocation } from 'react-router-dom';
import { FinancialLoadingBar } from '../FinancialLoadingBar';
import { FinancialReportExportActions } from '../FinancialReportExportActions';
import {
  FinancialComputeAlert,
  FinancialReportBody,
  FinancialReportPage,
} from '../FinancialReportPage';
import { ExpensesByCategoryFilters } from './ExpensesByCategoryFilters';
import { ExpensesByCategoryTable } from './ExpensesByCategoryTable';
import {
  DashboardActionsBar,
  DashboardPageContent,
  FinancialSheetSkeleton,
  FinancialStatement,
  FormattedMessage as T,
  Icon,
} from '@/components';
import { AbilitySubject, ReportsAction } from '@/constants/abilityOption';
import {
  useExpensesByCategory,
  useExpensesByCategoryDownloads,
} from '@/hooks/query/FinancialReports/use-expenses-by-category';
import { useAbilityContext } from '@/hooks/utils/useAbilityContext';

export function ExpensesByCategory() {
  const ability = useAbilityContext();
  if (
    !ability.can(ReportsAction.READ_EXPENSES_BY_CATEGORY, AbilitySubject.Report)
  ) {
    return (
      <DashboardPageContent>
        <NonIdealState
          title={intl.get('report.expenses_by_category.no_access')}
        />
      </DashboardPageContent>
    );
  }
  return <ExpensesByCategoryReport />;
}

function ExpensesByCategoryReport() {
  const [isFilterOpen, setIsFilterOpen] = useState(false);
  const history = useHistory();
  const { search } = useLocation();
  const params = new URLSearchParams(search);
  const today = moment().locale('en');
  const filters =
    params.has('fromDate') || params.has('toDate')
      ? {
          fromDate: params.get('fromDate') ?? '',
          toDate: params.get('toDate') ?? '',
        }
      : {
          fromDate: today.clone().startOf('month').format('YYYY-MM-DD'),
          toDate: today.format('YYYY-MM-DD'),
        };
  const query = {
    fromDate: filters.fromDate || undefined,
    toDate: filters.toDate || undefined,
  };
  const { data, isFetching, isPending, isError, refetch } =
    useExpensesByCategory(query);
  const downloads = useExpensesByCategoryDownloads(query);

  const applyFilters = (values: typeof filters) => {
    const nextSearch = `?${new URLSearchParams(values)}`;
    if (nextSearch === search) {
      void refetch();
    } else {
      history.push({ search: nextSearch });
    }
    setIsFilterOpen(false);
  };

  return (
    <FinancialReportPage name="expenses-by-category">
      <DashboardActionsBar>
        <NavbarGroup>
          <Button
            className="button--gray-highlight"
            minimal
            icon={<Icon icon="refresh-16" iconSize={16} />}
            text={<T id="recalc_report" />}
            onClick={() => refetch()}
          />
          <NavbarDivider />
          <Button
            className="button--table-views"
            minimal
            icon={<Icon icon="cog-16" iconSize={16} />}
            text={
              <T id={isFilterOpen ? 'hide_customizer' : 'customize_report'} />
            }
            active={isFilterOpen}
            aria-expanded={isFilterOpen}
            onClick={() => setIsFilterOpen((open) => !open)}
          />
          <NavbarDivider />
          <FinancialReportExportActions
            downloads={downloads}
            filename={intl.get('report.expenses_by_category.filename')}
            errorMessage={intl.get('report.expenses_by_category.export_failed')}
            disabled={!data || isError}
          />
        </NavbarGroup>
      </DashboardActionsBar>
      {data?.meta.isCostComputeRunning && (
        <FinancialComputeAlert>
          <Icon icon="info-block" iconSize={12} />
          <T id="just_a_moment_we_re_calculating_your_cost_transactions" />
          <Button minimal small onClick={() => refetch()}>
            <T id="refresh" />
          </Button>
        </FinancialComputeAlert>
      )}
      <DashboardPageContent>
        <FinancialStatement>
          <ExpensesByCategoryFilters
            filters={filters}
            isOpen={isFilterOpen}
            onClose={() => setIsFilterOpen(false)}
            onApply={applyFilters}
          />
          {isFetching && <FinancialLoadingBar />}
          <FinancialReportBody>
            {isPending ? (
              <FinancialSheetSkeleton />
            ) : isError ? (
              <NonIdealState
                title={intl.get('report.expenses_by_category.load_error')}
                action={
                  <Button onClick={() => refetch()}>
                    <T id="report.retry" />
                  </Button>
                }
              />
            ) : (
              <ExpensesByCategoryTable report={data} />
            )}
          </FinancialReportBody>
        </FinancialStatement>
      </DashboardPageContent>
    </FinancialReportPage>
  );
}
