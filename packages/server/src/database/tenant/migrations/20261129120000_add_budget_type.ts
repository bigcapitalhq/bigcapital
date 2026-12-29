import type { Knex } from 'knex';
import { ACCOUNT_ROOT_TYPE, ACCOUNT_TYPES } from '../../../constants/accounts';

const balanceSheetAccountTypes = ACCOUNT_TYPES.filter(
  ({ rootType }) =>
    rootType === ACCOUNT_ROOT_TYPE.ASSET ||
    rootType === ACCOUNT_ROOT_TYPE.LIABILITY ||
    rootType === ACCOUNT_ROOT_TYPE.EQUITY,
).map(({ key }) => key);

const profitAndLossAccountTypes = ACCOUNT_TYPES.filter(
  ({ rootType }) =>
    rootType === ACCOUNT_ROOT_TYPE.INCOME ||
    rootType === ACCOUNT_ROOT_TYPE.EXPENSE,
).map(({ key }) => key);

export async function up(knex: Knex): Promise<void> {
  if (!(await knex.schema.hasColumn('budgets', 'budget_type'))) {
    await knex.schema.alterTable('budgets', (table) => {
      table.enu('budget_type', ['balance_sheet', 'profit_and_loss']).nullable();
    });
  }

  const entriesOutside = (accountTypes: string[]) =>
    knex('budget_entries')
      .join('accounts', 'accounts.id', 'budget_entries.account_id')
      .where('budget_entries.budget_id', knex.ref('budgets.id'))
      .where((query) => {
        query
          .whereNotIn('accounts.account_type', accountTypes)
          .orWhereNull('accounts.account_type');
      });

  await knex('budgets')
    .whereNull('budget_type')
    .whereNotExists(entriesOutside(profitAndLossAccountTypes))
    .update({ budget_type: 'profit_and_loss' });

  // Mixed budgets retain both sets of entries with a null budget type.
  await knex('budgets')
    .whereNull('budget_type')
    .whereNotExists(entriesOutside(balanceSheetAccountTypes))
    .update({ budget_type: 'balance_sheet' });
}

export async function down(knex: Knex): Promise<void> {
  await knex.schema.alterTable('budgets', (table) => {
    table.dropColumn('budget_type');
  });
}
