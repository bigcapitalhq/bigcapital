import { Button, Classes, Intent, Popover, Tag } from '@blueprintjs/core';
import {
  BuildingIcon,
  CreditCardIcon,
  CurrencyDollarIcon,
  DotsThreeIcon,
} from '@blueprintjs/icons/next';
import { createColumnHelper } from '@tanstack/react-table';
import { useMemo, useState } from 'react';
import intl from 'react-intl-universal';
import { Link } from 'react-router-dom';
import { CashFlowAccountActionsMenu } from './CashFlowAccountActionsMenu';
import type { BankingAccountsListResponse } from '@bigcapital/sdk-ts';
import type { BP_TableFeatures } from '@bigcapitalhq/blueprintjs-react-table';
import { Money } from '@/components';
import { ACCOUNT_TYPE } from '@/constants/accountTypes';

export type CashflowAccountRow = BankingAccountsListResponse[number] & {
  // The accounts endpoint includes the Plaid mask separately from the ledger code.
  accountMask?: string | null;
};

const accountTypes: Record<
  string,
  { label: string; icon: React.ReactElement }
> = {
  [ACCOUNT_TYPE.BANK]: {
    label: 'cash_flow.accounts.bank',
    icon: <BuildingIcon size={18} />,
  },
  [ACCOUNT_TYPE.CASH]: {
    label: 'cash',
    icon: <CurrencyDollarIcon size={18} />,
  },
  [ACCOUNT_TYPE.CREDIT_CARD]: {
    label: 'credit',
    icon: <CreditCardIcon size={18} />,
  },
};

function accountName({ name, accountMask }: CashflowAccountRow) {
  const mask = accountMask && !name.endsWith(accountMask) ? accountMask : null;
  return { name, mask, fullName: mask ? `${name} ${mask}` : name };
}

function accountSource({ isFeedsActive, isFeedsPaused }: CashflowAccountRow) {
  if (!isFeedsActive) {
    return intl.get('cash_flow.accounts.manual');
  }
  return intl.get(
    isFeedsPaused
      ? 'cash_flow.accounts.connected_via_plaid'
      : 'cash_flow.accounts.synced_via_plaid',
  );
}

function AccountLogo({ account }: { account: CashflowAccountRow }) {
  const [failedLogo, setFailedLogo] = useState<string>();
  const logo = account.plaidInstitutionLogo;

  if (logo && logo !== failedLogo) {
    return (
      <img
        className="cashflow-account-logo"
        src={logo}
        alt={account.plaidInstitutionName ?? ''}
        onError={() => setFailedLogo(logo)}
      />
    );
  }
  return (
    <span className="cashflow-account-logo" aria-hidden="true">
      {accountTypes[account.accountType]?.icon ?? <BuildingIcon size={18} />}
    </span>
  );
}

function AccountCell({ account }: { account: CashflowAccountRow }) {
  const { name, mask, fullName } = accountName(account);
  const details = [
    fullName,
    account.code && `${intl.get('code')} ${account.code}`,
    account.amount != null &&
      account.formattedAmount &&
      `${intl.get('balance')} ${account.formattedAmount}`,
    account.lastFeedsUpdatedAtFormatted,
  ]
    .filter(Boolean)
    .join('\n');

  return (
    <Link
      className="cashflow-account-link"
      to={`/bank-accounts/${account.id}/transactions`}
      onClick={(event) => event.stopPropagation()}
      title={details}
    >
      <AccountLogo account={account} />
      <span className="cashflow-account-info">
        <span className="cashflow-account-name">
          <span>{name}</span>
          {mask && <span> {mask}</span>}
        </span>
        <span className="cashflow-account-source">
          {accountSource(account)}
        </span>
      </span>
    </Link>
  );
}

function AccountStatus({ account }: { account: CashflowAccountRow }) {
  if (!account.isFeedsActive) {
    return (
      <Tag minimal round>
        {intl.get('cash_flow.accounts.not_connected')}
      </Tag>
    );
  }
  if (account.isFeedsPaused) {
    return (
      <Tag minimal round intent={Intent.WARNING}>
        {intl.get('cash_flow.accounts.paused')}
      </Tag>
    );
  }
  return (
    <Tag minimal round intent={Intent.SUCCESS}>
      {intl.get('cash_flow.accounts.synced')}
    </Tag>
  );
}

const column = createColumnHelper<BP_TableFeatures, CashflowAccountRow>();

function balanceColumn(key: 'bankBalance' | 'amount', header: string) {
  return column.accessor(key, {
    header,
    size: 180,
    meta: { textAlign: 'right', tabularNums: true },
    cell: ({ getValue, row }) => {
      const amount = getValue();
      return amount == null ? (
        <span className={Classes.TEXT_MUTED}>—</span>
      ) : (
        <Money amount={amount} currency={row.original.currencyCode} />
      );
    },
  });
}

export function useCashFlowAccountsTableColumns() {
  return useMemo(
    () =>
      column.columns([
        column.accessor('name', {
          header: intl.get('account'),
          size: 320,
          meta: {
            headCellInnerClassName: 'cashflow-account-name-cell',
            bodyCellClassName: 'cashflow-account-name-cell',
          },
          cell: ({ row }) => <AccountCell account={row.original} />,
        }),
        column.display({
          id: 'status',
          header: intl.get('status'),
          size: 144,
          cell: ({ row }) => <AccountStatus account={row.original} />,
        }),
        column.accessor('accountType', {
          header: intl.get('type'),
          size: 110,
          meta: { bodyCellInnerClassName: Classes.TEXT_MUTED },
          cell: ({ getValue }) => {
            const type = accountTypes[getValue()];
            return type ? intl.get(type.label) : getValue();
          },
        }),
        balanceColumn(
          'bankBalance',
          intl.get('homepage.bank_account.bank_balance'),
        ),
        balanceColumn(
          'amount',
          intl.get('cash_flow.accounts.bigcapital_balance'),
        ),
        column.display({
          id: 'actions',
          size: 56,
          enableResizing: false,
          meta: { textAlign: 'center' },
          cell: ({ row }) => (
            <Popover
              minimal
              placement="bottom-end"
              content={<CashFlowAccountActionsMenu account={row.original} />}
            >
              <Button
                minimal
                icon={<DotsThreeIcon style={{ transform: 'rotate(90deg)' }} />}
                aria-label={intl.get('cash_flow.accounts.actions', {
                  name: accountName(row.original).fullName,
                })}
              />
            </Popover>
          ),
        }),
      ]),
    [],
  );
}
