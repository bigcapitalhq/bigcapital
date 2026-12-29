import { Inject, Injectable } from '@nestjs/common';
import { I18nService } from 'nestjs-i18n';
import { Account } from '@/modules/Accounts/models/Account.model';
import { getBalanceSheetSchema } from '@/modules/FinancialStatements/modules/BalanceSheet/BalanceSheetSchema';
import { getProfitLossSheetSchema } from '@/modules/FinancialStatements/modules/ProfitLossSheet/ProfitLossSchema';
import { TenantModelProxy } from '@/modules/System/models/TenantBaseModel';
import type {
  BudgetAccountsResponseDto,
  BudgetAccountTreeRowDto,
} from '../dtos/BudgetAccountsResponse.dto';
import { Budget } from '../models/Budget';
import { BUDGET_ACCOUNT_ROOT_TYPES, BudgetType } from '../types/Budgets.types';

interface StatementSection {
  name: string;
  accountsTypes?: readonly string[];
  children?: readonly StatementSection[];
}

interface AccountNode {
  account: Account;
  row: BudgetAccountTreeRowDto;
}

@Injectable()
export class GetBudgetAccounts {
  constructor(
    private readonly i18n: I18nService,

    @Inject(Account.name)
    private readonly accountModel: TenantModelProxy<typeof Account>,

    @Inject(Budget.name)
    private readonly budgetModel: TenantModelProxy<typeof Budget>,
  ) {}

  public async getBudgetAccounts(
    budgetId?: number,
    { includeActiveAccounts = true }: { includeActiveAccounts?: boolean } = {},
  ): Promise<BudgetAccountsResponseDto> {
    const [accounts, budget] = await Promise.all([
      this.accountModel()
        .query()
        .select(
          'id',
          'name',
          'code',
          'accountType',
          'parentAccountId',
          'active',
        ),
      budgetId === undefined
        ? undefined
        : this.budgetModel()
            .query()
            .findById(budgetId)
            .withGraphFetched('entries')
            .modifyGraph('entries', (query) => query.select('accountId'))
            .throwIfNotFound(),
    ]);
    const savedAccounts = new Set(
      budget?.entries.map(({ accountId }) => accountId),
    );
    const rootAccounts = this.getAccountRoots(
      accounts.filter(
        ({ id, active }) =>
          savedAccounts.has(id) || (includeActiveAccounts && active),
      ),
    );
    const balanceSheet: AccountNode[] = [];
    const profitAndLoss: AccountNode[] = [];
    const unclassifiedAccounts: BudgetAccountTreeRowDto[] = [];

    for (const node of rootAccounts) {
      const rootType = node.account.accountRootType;
      if (
        BUDGET_ACCOUNT_ROOT_TYPES[BudgetType.BalanceSheet].includes(rootType)
      ) {
        balanceSheet.push(node);
      } else if (
        BUDGET_ACCOUNT_ROOT_TYPES[BudgetType.ProfitAndLoss].includes(rootType)
      ) {
        profitAndLoss.push(node);
      } else {
        unclassifiedAccounts.push(node.row);
      }
    }

    return {
      balanceSheet: this.getStatementRows(
        getBalanceSheetSchema(),
        balanceSheet,
      ),
      profitAndLoss: this.getStatementRows(
        getProfitLossSheetSchema(),
        profitAndLoss,
      ),
      unclassifiedAccounts,
    };
  }

  private getAccountRoots(accounts: Account[]): AccountNode[] {
    const nodes = new Map<number, AccountNode>();
    const roots: AccountNode[] = [];

    accounts.sort((left, right) =>
      (left.code ?? '').localeCompare(right.code ?? '', undefined, {
        numeric: true,
      }),
    );
    for (const account of accounts) {
      nodes.set(account.id, {
        account,
        row: {
          id: `account:${account.id}`,
          name: account.name,
          account: {
            id: account.id,
            code: account.code ?? '',
            accountTypeLabel: account.accountTypeLabel
              ? this.i18n.t(account.accountTypeLabel)
              : account.accountType,
            rootType: account.accountRootType ?? '',
          },
          children: [],
        },
      });
    }

    for (const node of nodes.values()) {
      const { parentAccountId, accountType } = node.account;
      const parent =
        parentAccountId === null ? undefined : nodes.get(parentAccountId);
      if (
        parent &&
        parent !== node &&
        parent.account.accountType === accountType
      ) {
        parent.row.children.push(node.row);
      } else {
        roots.push(node);
      }
    }
    return roots;
  }

  private getStatementRows(
    sections: readonly StatementSection[],
    roots: AccountNode[],
  ): BudgetAccountTreeRowDto[] {
    const groupedIds = new Set<number>();

    const getSectionRows = (
      nodes: readonly StatementSection[],
    ): BudgetAccountTreeRowDto[] =>
      nodes.flatMap((section) => {
        const children = getSectionRows(section.children ?? []);

        if (section.accountsTypes) {
          for (const { account, row } of roots) {
            if (
              section.accountsTypes.includes(account.accountType) &&
              !groupedIds.has(account.id)
            ) {
              groupedIds.add(account.id);
              children.push(row);
            }
          }
        }

        return children.length > 0
          ? [
              {
                id: `section:${section.name}`,
                name: this.i18n.t(section.name),
                children,
              },
            ]
          : [];
      });

    const sectionRows = getSectionRows(sections);
    return [
      ...sectionRows,
      ...roots
        .filter(({ account }) => !groupedIds.has(account.id))
        .map(({ row }) => row),
    ];
  }
}
