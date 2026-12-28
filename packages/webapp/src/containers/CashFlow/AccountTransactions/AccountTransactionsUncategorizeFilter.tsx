import { Button, type ButtonProps, Divider } from '@blueprintjs/core';
import intl from 'react-intl-universal';
import { useAccountTransactionsContext } from './AccountTransactionsProvider';
import { AccountUncategorizedDateFilter } from './UncategorizedTransactions/AccountUncategorizedDateFilter';
import { Group } from '@/components';

type TransactionFilter = 'all' | 'recognized' | 'pending' | 'excluded';

interface AccountTransactionsUncategorizeFilterProps {
  activeFilter: string;
  onChange: (filter: TransactionFilter) => void;
}

/**
 * Renders the status and date filters for uncategorized transactions.
 */
export function AccountTransactionsUncategorizeFilter({
  activeFilter,
  onChange,
}: AccountTransactionsUncategorizeFilterProps) {
  const { bankAccountMetaSummary } = useAccountTransactionsContext();

  const totalUncategorized =
    bankAccountMetaSummary?.totalUncategorizedTransactions ?? 0;
  const totalRecognized =
    bankAccountMetaSummary?.totalRecognizedTransactions ?? 0;

  const totalPending = bankAccountMetaSummary?.totalPendingTransactions ?? 0;

  /**
   * Keeps each button's pressed state and selection in sync with the URL.
   */
  function getFilterButtonProps(filter: TransactionFilter): ButtonProps {
    const active = activeFilter === filter;
    return {
      size: 'small',
      intent: active ? 'primary' : 'none',
      variant: 'outlined',
      'aria-pressed': active,
      /**
       * Switches the transaction table to this filter.
       */
      onClick() {
        onChange(filter);
      },
    };
  }

  return (
    <Group position="apart" style={{ marginBottom: 14 }}>
      <Group align="stretch" spacing={6}>
        <Button {...getFilterButtonProps('all')}>
          {intl.get('cash_flow.filters.all', { count: totalUncategorized })}
        </Button>
        <Button {...getFilterButtonProps('recognized')}>
          {intl.get('cash_flow.filters.recognized', { count: totalRecognized })}
        </Button>
        {totalPending > 0 && (
          <Button {...getFilterButtonProps('pending')}>
            {intl.get('cash_flow.filters.pending', { count: totalPending })}
          </Button>
        )}
        <Divider />
        <AccountUncategorizedDateFilter />
      </Group>

      <Button {...getFilterButtonProps('excluded')}>
        {intl.get('cash_flow.filters.excluded')}
      </Button>
    </Group>
  );
}
