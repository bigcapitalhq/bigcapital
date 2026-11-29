import type { Knex } from 'knex';
import type { ModelObject } from 'objection';
import { ACCOUNT_ROOT_TYPE } from '@/constants/accounts';
import type { Budget } from '../models/Budget';
import type { CreateBudgetDto, EditBudgetDto } from '../dtos/Budget.dto';

export enum BudgetType {
  BalanceSheet = 'balance_sheet',
  ProfitAndLoss = 'profit_and_loss',
}

export const BUDGET_ACCOUNT_ROOT_TYPES: Record<BudgetType, readonly string[]> =
  {
    [BudgetType.BalanceSheet]: [
      ACCOUNT_ROOT_TYPE.ASSET,
      ACCOUNT_ROOT_TYPE.LIABILITY,
      ACCOUNT_ROOT_TYPE.EQUITY,
    ],
    [BudgetType.ProfitAndLoss]: [
      ACCOUNT_ROOT_TYPE.INCOME,
      ACCOUNT_ROOT_TYPE.EXPENSE,
    ],
  };

export enum BudgetAction {
  View = 'View',
  Create = 'Create',
  Edit = 'Edit',
  Delete = 'Delete',
}

export const ERRORS = {
  BUDGET_ENTRIES_ACCOUNT_NOT_FOUND: 'BUDGET_ENTRIES_ACCOUNT_NOT_FOUND',
  BUDGET_ENTRIES_ACCOUNT_TYPE_MISMATCH: 'BUDGET_ENTRIES_ACCOUNT_TYPE_MISMATCH',
  BUDGET_ENTRY_DATE_OUT_OF_RANGE: 'BUDGET_ENTRY_DATE_OUT_OF_RANGE',
  BUDGET_ENTRY_DUPLICATE_DATE: 'BUDGET_ENTRY_DUPLICATE_DATE',
  BUDGET_INVALID_DATE_RANGE: 'BUDGET_INVALID_DATE_RANGE',
  BUDGET_PREFILL_INVALID_SOURCE_YEAR: 'BUDGET_PREFILL_INVALID_SOURCE_YEAR',
  BUDGETING_FEATURE_NOT_ENABLED: 'BUDGETING_FEATURE_NOT_ENABLED',
};

export interface IBudgetCreatingPayload {
  createBudgetDTO: CreateBudgetDto;
  trx: Knex.Transaction;
}

export interface IBudgetCreatedPayload {
  budget: ModelObject<Budget>;
  createBudgetDTO: CreateBudgetDto;
  trx: Knex.Transaction;
}

export interface IBudgetEditingPayload {
  editBudgetDTO: EditBudgetDto;
  oldBudget: ModelObject<Budget>;
  trx: Knex.Transaction;
}

export interface IBudgetEditedPayload {
  budget: ModelObject<Budget>;
  editBudgetDTO: EditBudgetDto;
  oldBudget: ModelObject<Budget>;
  trx: Knex.Transaction;
}

export interface IBudgetDeletingPayload {
  oldBudget: ModelObject<Budget>;
  trx: Knex.Transaction;
}

export interface IBudgetDeletedPayload {
  budgetId: number;
  oldBudget: ModelObject<Budget>;
  trx: Knex.Transaction;
}
