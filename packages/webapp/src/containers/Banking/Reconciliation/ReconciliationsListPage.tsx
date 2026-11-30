import {
  Alignment,
  Button,
  Callout,
  Classes,
  Intent,
  NavbarDivider,
  NavbarGroup,
} from '@blueprintjs/core';
import React from 'react';
import intl from 'react-intl-universal';
import { useHistory, useParams } from 'react-router-dom';
import styled from 'styled-components';
import { ReconciliationsTable } from './ReconciliationsTable';
import type { TableQuery } from '@/store/store.types';
import {
  DashboardActionsBar,
  DashboardPageContent,
  EmptyStatus,
  Icon,
} from '@/components';
import { AccountDetailsBar } from '@/containers/CashFlow/AccountTransactions/AccountTransactionsDetailsBar';
import { ReconciliationTheme } from '@/containers/CashFlow/AccountTransactions/Reconciliation/styles';
import {
  formatReconciliationAccountPrompt,
  getReconciliationErrorMessage,
} from '@/containers/CashFlow/AccountTransactions/Reconciliation/utils';
import { useAccount, useCashflowAccounts } from '@/hooks/query';
import {
  useBankReconciliations,
  type BankReconciliationsListQuery,
} from '@/hooks/query/banking';

const DEFAULT_PAGE_SIZE = 20;

/**
 * Reconciliation history of a single bank account.
 */
export function ReconciliationsListPage() {
  const { accountId: accountIdParam } = useParams<{ accountId: string }>();
  const accountId = Number(accountIdParam);
  const history = useHistory();

  const [tableState, setTableState] = React.useState<Partial<TableQuery>>({
    pageIndex: 0,
    pageSize: DEFAULT_PAGE_SIZE,
  });

  // Table updates arrive separately (sorting, pagination), so merge them.
  const handleTableStateChange = React.useCallback(
    (updates: Partial<TableQuery>) => {
      setTableState((state) => ({ ...state, ...updates }));
    },
    [],
  );

  // Start from the first page whenever the account changes.
  React.useEffect(() => {
    setTableState((state) => ({ ...state, pageIndex: 0 }));
  }, [accountId]);

  const listQuery = React.useMemo<BankReconciliationsListQuery>(() => {
    const sort = tableState.sortBy?.[0];

    return {
      page: (tableState.pageIndex ?? 0) + 1,
      pageSize: tableState.pageSize ?? DEFAULT_PAGE_SIZE,
      ...(sort
        ? {
            columnSortBy:
              sort.id as BankReconciliationsListQuery['columnSortBy'],
            sortOrder: sort.desc ? 'desc' : 'asc',
          }
        : {}),
    };
  }, [tableState]);

  const {
    data: account,
    isLoading: isAccountLoading,
    isFetching: isAccountFetching,
    refetch: refetchAccount,
  } = useAccount(accountId);
  const { data: accounts } = useCashflowAccounts();
  const supportedAccounts = (accounts ?? []).filter(
    (account) => account.isReconciliationSupported,
  );

  const {
    data: listResponse,
    isLoading,
    isFetching,
    error,
    refetch,
  } = useBankReconciliations(accountId, listQuery);

  const reconciliations = listResponse?.data ?? [];
  const meta = listResponse?.meta;
  const total = listResponse?.pagination?.total;

  const hasLoadError = !isLoading && (Boolean(error) || !meta);
  const isUnsupported = !isLoading && meta !== undefined && !meta.isSupported;
  const isEmpty = !hasLoadError && !isUnsupported && !isLoading && total === 0;

  const handleBackClick = () => {
    history.push(`/cashflow-accounts/${accountId}/transactions`);
  };

  const handleRefreshClick = () => {
    refetchAccount();
    refetch();
  };

  const handleStartClick = () => {
    history.push(`/reconcile?accountId=${accountId}`);
  };

  const handleResumeClick = () => {
    if (!meta?.inProgressId) return;

    history.push(`/reconcile/${accountId}/${meta.inProgressId}`);
  };

  return (
    <PageTheme>
      <DashboardActionsBar>
        <NavbarGroup>
          <Button
            className={Classes.MINIMAL}
            icon={<Icon icon="arrow-left" iconSize={16} />}
            text={intl.get('banking.reconciliation.back_to_account')}
            onClick={handleBackClick}
          />
          <NavbarDivider />
          <Button
            className={Classes.MINIMAL}
            icon={<Icon icon="refresh-16" iconSize={14} />}
            text={intl.get('banking.reconciliation.refresh')}
            onClick={handleRefreshClick}
            loading={isFetching || isAccountFetching}
          />
        </NavbarGroup>

        <NavbarGroup align={Alignment.RIGHT}>
          {meta?.hasInProgress && meta.inProgressId ? (
            <Button
              minimal
              icon={<Icon icon="play-16" iconSize={16} />}
              text={intl.get('banking.reconciliation.resume')}
              onClick={handleResumeClick}
              data-testId="resume-reconciliation"
            />
          ) : (
            <Button
              intent={Intent.PRIMARY}
              icon={<Icon icon="plus" iconSize={16} />}
              text={intl.get('banking.reconciliation.new')}
              onClick={handleStartClick}
              data-testId="new-reconciliation"
            />
          )}
        </NavbarGroup>
      </DashboardActionsBar>

      <AccountDetailsBar
        accounts={supportedAccounts}
        accountId={accountId}
        accountName={account?.name ?? meta?.accountName}
        formattedAmount={
          account?.formattedAmount ?? meta?.formattedAccountAmount
        }
        bankBalanceFormatted={
          account?.bankBalanceFormatted || meta?.formattedBankBalance || '—'
        }
        isLoading={isAccountLoading}
        onAccountSelect={(id) =>
          history.push(`/cashflow-accounts/${id}/reconciliations`)
        }
      />

      <DashboardPageContent>
        {hasLoadError && (
          <ContentWrap>
            <Callout
              intent={Intent.DANGER}
              title={intl.get('banking.reconciliation.list_error_title')}
            >
              {getReconciliationErrorMessage(error, 'list_error')}
              <div style={{ marginTop: 12 }}>
                <Button
                  text={intl.get('banking.reconciliation.retry')}
                  onClick={() => refetch()}
                />
              </div>
            </Callout>
          </ContentWrap>
        )}

        {isUnsupported && (
          <ContentWrap>
            <Callout
              intent={Intent.WARNING}
              title={intl.get('banking.reconciliation.unavailable')}
            >
              {meta?.unsupportedReason ||
                intl.get('banking.reconciliation.unavailable_hint')}
            </Callout>
          </ContentWrap>
        )}

        {isEmpty && meta && (
          <EmptyStatus
            title={intl.get('banking.reconciliation.empty_history')}
            description={formatReconciliationAccountPrompt(meta.accountName)}
            action={
              <Button
                intent={Intent.PRIMARY}
                icon={<Icon icon="plus" iconSize={16} />}
                text={intl.get('banking.reconciliation.start')}
                onClick={handleStartClick}
              />
            }
          />
        )}

        {!hasLoadError && !isUnsupported && !isEmpty && (
          <ReconciliationsTable
            accountId={accountId}
            reconciliations={reconciliations}
            total={total}
            loading={isLoading}
            fetching={isFetching}
            query={tableState}
            setQuery={handleTableStateChange}
          />
        )}
      </DashboardPageContent>
    </PageTheme>
  );
}

const PageTheme = styled(ReconciliationTheme)`
  display: flex;
  flex: 1 0 0;
  flex-direction: column;
  min-height: 0;

  .dashboard__page-content,
  .dashboard__datatable {
    min-height: 0;
  }
`;

const ContentWrap = styled.div`
  padding: 20px 20px 30px;
`;
