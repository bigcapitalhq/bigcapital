import intl from 'react-intl-universal';
import { useHistory } from 'react-router-dom';
import { useReconciliationsTableColumns } from './hooks';
import type { ReconciliationTableRow } from './hooks';
import type { TableQuery } from '@/store/store.types';
import { createDashboardListTable } from '@/components/Datatable/DashboardListTable';
import { TABLES } from '@/constants/tables';

interface ReconciliationTableActions {
  onViewDetails: (reconciliation: ReconciliationTableRow) => void;
}

const Table = createDashboardListTable<
  ReconciliationTableRow,
  ReconciliationTableActions
>({
  tableName: TABLES.RECONCILIATIONS,
  rowName: 'reconciliation',
  identifierColumn: 'period',
});

interface ReconciliationsTableProps {
  accountId: number;
  reconciliations?: ReconciliationTableRow[];
  /** Server total; `undefined` keeps the current page while in flight. */
  total?: number;
  loading: boolean;
  fetching: boolean;
  query: Partial<TableQuery>;
  setQuery: (query: Partial<TableQuery>) => void;
}

/**
 * Reconciliations history of a single bank account.
 */
export function ReconciliationsTable({
  accountId,
  reconciliations,
  total,
  loading,
  fetching,
  query,
  setQuery,
}: ReconciliationsTableProps) {
  const columns = useReconciliationsTableColumns();
  const history = useHistory();

  const handleViewDetails = ({ id }: ReconciliationTableRow) => {
    history.push(`/cashflow-accounts/${accountId}/reconciliations/${id}`);
  };

  return (
    <Table
      columns={columns}
      data={reconciliations}
      total={total}
      loading={loading}
      fetching={fetching}
      compact={true}
      query={query}
      setQuery={setQuery}
      emptyMessage={intl.get('there_is_no_results_in_the_table')}
      actions={{ onViewDetails: handleViewDetails }}
    />
  );
}
