import { useMemo } from 'react';
import intl from 'react-intl-universal';
import type { DataTableColumn } from '@/components/Datatable/types';
import type { ManualJournalTemplate } from '@bigcapital/sdk-ts';
import type { UseSortByColumnOptions } from 'react-table';
import {
  CommercialDocEntriesTable,
  DrawerLoading,
  TextOverviewTooltipCell,
} from '@/components';
import { TableStyle } from '@/constants';
import { AbilitySubject, AccountAction } from '@/constants/abilityOption';
import { useAccounts } from '@/hooks/query/accounts';
import { useAbilityContext } from '@/hooks/utils/useAbilityContext';

interface JournalTemplateEntryRow {
  accountName: string;
  note: string;
  side: string;
  debit: string;
  credit: string;
}

type JournalTemplateEntryColumn = DataTableColumn<JournalTemplateEntryRow> &
  UseSortByColumnOptions<JournalTemplateEntryRow>;

const textColumn = {
  Cell: TextOverviewTooltipCell,
  disableSortBy: true,
  textOverview: true,
};

export function JournalTemplateEntriesTable({
  template,
}: {
  template: ManualJournalTemplate;
}) {
  const { entries, enterAmount } = template;
  const ability = useAbilityContext();
  const canViewAccounts = ability.can(
    AccountAction.View,
    AbilitySubject.Account,
  );
  const accounts = useAccounts(
    { structure: 'flat' },
    { enabled: canViewAccounts },
  );
  const activeAccounts = canViewAccounts ? accounts.data : undefined;
  const accountNames = useMemo(
    () => new Map(activeAccounts?.map(({ id, name }) => [id, name])),
    [activeAccounts],
  );
  const inactiveAccountsQuery = useAccounts(
    { structure: 'flat', onlyInactive: true },
    {
      enabled:
        canViewAccounts &&
        accounts.isSuccess &&
        entries.some(({ accountId }) => !accountNames.has(accountId)),
    },
  );
  const inactiveAccounts = canViewAccounts
    ? inactiveAccountsQuery.data
    : undefined;
  const locale = intl.getInitOptions().currentLocale;

  const rows = useMemo<JournalTemplateEntryRow[]>(() => {
    const inactiveNames = new Map(
      inactiveAccounts?.map(({ id, name }) => [id, name]),
    );
    const amountFormat = new Intl.NumberFormat(locale, {
      maximumFractionDigits: 3,
    });

    return entries.map(({ accountId, amount, note, side }) => {
      const displayedAmount =
        amount == null ? '—' : amountFormat.format(amount);

      return {
        accountName:
          accountNames.get(accountId) ??
          inactiveNames.get(accountId) ??
          intl.get('journal_template.unavailable_option', { id: accountId }),
        note: note || '—',
        side: intl.get(side),
        debit: side === 'debit' ? displayedAmount : '—',
        credit: side === 'credit' ? displayedAmount : '—',
      };
    });
  }, [entries, accountNames, inactiveAccounts, locale]);

  const columns = useMemo(() => {
    const columns: JournalTemplateEntryColumn[] = [
      {
        Header: intl.get('account_name'),
        accessor: 'accountName',
        width: 160,
        ...textColumn,
      },
      { Header: intl.get('note'), accessor: 'note', width: 145, ...textColumn },
    ];

    if (enterAmount) {
      columns.push(
        {
          Header: intl.get('debit'),
          accessor: 'debit',
          width: 90,
          align: 'right',
          disableSortBy: true,
        },
        {
          Header: intl.get('credit'),
          accessor: 'credit',
          width: 90,
          align: 'right',
          disableSortBy: true,
        },
      );
    } else {
      columns.push({
        Header: intl.get('journal_template.debit_or_credit'),
        accessor: 'side',
        width: 125,
        disableSortBy: true,
      });
    }

    return columns;
  }, [enterAmount]);

  return (
    <DrawerLoading
      loading={accounts.isLoading || inactiveAccountsQuery.isLoading}
    >
      <CommercialDocEntriesTable
        columns={columns}
        data={rows}
        styleName={TableStyle.Constrant}
      />
    </DrawerLoading>
  );
}
