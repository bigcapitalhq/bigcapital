import { Divider } from '@blueprintjs/core';
import { useAccountTransactionsContext } from './AccountTransactionsProvider';
import { AccountUncategorizedDateFilter } from './UncategorizedTransactions/AccountUncategorizedDateFilter';
import { Group } from '@/components';
import { TagsControl } from '@/components/TagsControl';

export function AccountTransactionsUncategorizeFilter() {
  const {
    bankAccountMetaSummary,
    uncategorizedFilter,
    setUncategorizedFilter,
  } = useAccountTransactionsContext();

  const totalUncategorized =
    bankAccountMetaSummary?.totalUncategorizedTransactions ?? 0;
  const totalRecognized =
    bankAccountMetaSummary?.totalRecognizedTransactions ?? 0;

  const totalPending = bankAccountMetaSummary?.totalPendingTransactions ?? 0;

  const options = [
    {
      value: 'all',
      label: (
        <>
          All <strong>({totalUncategorized})</strong>
        </>
      ),
    },
    {
      value: 'recognized',
      label: (
        <>
          Recognized <strong>({totalRecognized})</strong>
        </>
      ),
    },
  ];
  if (totalPending > 0) {
    options.push({
      value: 'pending',
      label: (
        <>
          Pending <strong>({totalPending})</strong>
        </>
      ),
    });
  }

  return (
    <Group position={'apart'} style={{ marginBottom: 14 }}>
      <Group align={'stretch'} spacing={10}>
        <TagsControl
          options={options}
          value={uncategorizedFilter}
          onValueChange={setUncategorizedFilter}
        />
        <Divider />
        <AccountUncategorizedDateFilter />
      </Group>

      <TagsControl
        options={[{ value: 'excluded', label: 'Excluded' }]}
        value={uncategorizedFilter}
        onValueChange={setUncategorizedFilter}
      />
    </Group>
  );
}
