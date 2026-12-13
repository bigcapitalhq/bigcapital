import { Button, type ButtonProps, Divider } from '@blueprintjs/core';
import intl from 'react-intl-universal';
import { useAccountTransactionsContext } from './AccountTransactionsProvider';
import { AccountUncategorizedDateFilter } from './UncategorizedTransactions/AccountUncategorizedDateFilter';
import { Group } from '@/components';
import { useAppQueryString } from '@/hooks';

type TransactionFilter = 'all' | 'recognized' | 'pending' | 'excluded';

/** Renders the status and date filters for uncategorized transactions. */
export function AccountTransactionsUncategorizeFilter() {
  const { bankAccountMetaSummary } = useAccountTransactionsContext();
  const [locationQuery, setLocationQuery] = useAppQueryString();
  const activeFilter = locationQuery?.uncategorizedFilter || 'all';

  const totalUncategorized =
    bankAccountMetaSummary?.totalUncategorizedTransactions ?? 0;
  const totalRecognized =
    bankAccountMetaSummary?.totalRecognizedTransactions ?? 0;

  const totalPending = bankAccountMetaSummary?.totalPendingTransactions ?? 0;

  /** Keeps each button's pressed state and selection in sync with the URL. */
  function getFilterButtonProps(filter: TransactionFilter): ButtonProps {
    const active = activeFilter === filter;
    return {
      size: 'small',
      intent: 'none',
      variant: active ? 'solid' : 'outlined',
      active,
      'aria-pressed': active,
      /** Switches the transaction table to this filter. */
      onClick() {
        setLocationQuery({ uncategorizedFilter: filter });
      },
    };
  }

  return (
    <Group position="apart" style={{ marginBottom: 14 }}>
      <Group align="stretch" spacing={10}>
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
