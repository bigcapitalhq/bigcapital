import { BadRequestException } from '@nestjs/common';
import { isISO8601 } from 'class-validator';
import { ReportsAction } from '../types/Report.types';

export const reportActions: Record<string, ReportsAction> = {
  'balance-sheet': ReportsAction.READ_BALANCE_SHEET,
  'trial-balance-sheet': ReportsAction.READ_TRIAL_BALANCE_SHEET,
  'profit-loss-sheet': ReportsAction.READ_PROFIT_LOSS,
  'cash-flow': ReportsAction.READ_CASHFLOW,
  'journal-sheet': ReportsAction.READ_JOURNAL,
  'general-ledger': ReportsAction.READ_GENERAL_LEDGET,
  'reconciliation-status': ReportsAction.READ_RECONCILIATION_STATUS,
  'receivable-aging-summary': ReportsAction.READ_AR_AGING_SUMMARY,
  'payable-aging-summary': ReportsAction.READ_AP_AGING_SUMMARY,
  'purchases-by-items': ReportsAction.READ_PURCHASES_BY_ITEMS,
  'expense-details': ReportsAction.READ_EXPENSE_DETAILS,
  'sales-by-items': ReportsAction.READ_SALES_BY_ITEMS,
  'customers-balance-summary': ReportsAction.READ_CUSTOMERS_SUMMARY_BALANCE,
  'vendors-balance-summary': ReportsAction.READ_VENDORS_SUMMARY_BALANCE,
  'transactions-by-customers': ReportsAction.READ_CUSTOMERS_TRANSACTIONS,
  'transactions-by-vendors': ReportsAction.READ_VENDORS_TRANSACTIONS,
  'inventory-item-details': ReportsAction.READ_INVENTORY_ITEM_DETAILS,
  'inventory-valuation': ReportsAction.READ_INVENTORY_VALUATION_SUMMARY,
  'inventory-summary': ReportsAction.READ_INVENTORY_SUMMARY,
  'sales-tax-liability-summary': ReportsAction.READ_SALES_TAX_LIABILITY_SUMMARY,
};

const fields = new Set([
  'basis',
  'displayColumnsType',
  'displayColumnsBy',
  'filterByOption',
  'columnSortBy',
  'sortOrder',
  'transactionType',
  'status',
]);
const flags = new Set([
  'previousYear',
  'previousYearAmountChange',
  'previousYearPercentageChange',
  'previousPeriod',
  'previousPeriodAmountChange',
  'previousPeriodPercentageChange',
  'percentageColumn',
  'percentageRow',
  'percentageIncome',
  'percentageExpense',
  'percentageOfColumn',
  'percentageOfRow',
]);
const dimensions = new Set([
  'branchesIds',
  'accountsIds',
  'accountIds',
  'itemsIds',
  'warehousesIds',
  'customersIds',
  'vendorsIds',
]);

/** Accept only scalar formatting options supported by report queries. */
function validFormat(value: unknown) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  for (const [key, option] of Object.entries(value)) {
    if (
      key === 'precision' &&
      Number.isInteger(Number(option)) &&
      Number(option) >= 0 &&
      Number(option) <= 20
    )
      continue;
    if (
      ['showZero', 'showInRed', 'divideOn1000'].includes(key) &&
      typeof option === 'boolean'
    )
      continue;
    if (
      ['formatMoney', 'negativeFormat'].includes(key) &&
      typeof option === 'string' &&
      option.length < 50
    )
      continue;
    return false;
  }
  return true;
}

/** Validate a single report setting before making it reusable in another session. */
function validSetting(key: string, value: unknown) {
  if (key === 'numberFormat') return validFormat(value);
  if (dimensions.has(key))
    return (
      Array.isArray(value) &&
      value.length <= 500 &&
      value.every(
        /** Accept numeric IDs from the selector or the URL. */
        (id) =>
          ['number', 'string'].includes(typeof id) &&
          /^[1-9]\d*$/.test(String(id)),
      )
    );
  if (flags.has(key)) return typeof value === 'boolean';
  if (fields.has(key)) return typeof value === 'string' && value.length <= 150;
  if (key === 'dateRange')
    return (
      typeof value === 'string' &&
      [
        'today',
        'this_week',
        'this_month',
        'this_quarter',
        'this_year',
        'last_month',
        'last_quarter',
        'last_year',
        'custom',
        'all_dates',
      ].includes(value)
    );
  if (['fromDate', 'toDate', 'asDate'].includes(key))
    return (
      value === '' ||
      (typeof value === 'string' &&
        /^\d{4}-\d{2}-\d{2}$/.test(value) &&
        isISO8601(value, { strict: true }))
    );
  if (['agingDaysBefore', 'agingPeriods', 'accountId'].includes(key))
    return (
      typeof value === 'number' && Number.isSafeInteger(value) && value > 0
    );
  return false;
}

/** Reject unsupported settings and oversized configurations. */
export function validateConfiguration(config: Record<string, unknown>) {
  if (JSON.stringify(config).length > 32000)
    throw new BadRequestException('Report settings too large');
  for (const [key, value] of Object.entries(config)) {
    if (!validSetting(key, value))
      throw new BadRequestException('Invalid report setting: ' + key);
  }
}
