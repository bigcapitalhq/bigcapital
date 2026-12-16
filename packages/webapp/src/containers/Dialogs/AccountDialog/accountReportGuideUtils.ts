import intl from 'react-intl-universal';
import { ACCOUNT_TYPE } from '@/constants/accountTypes';

export interface ReportRow {
  label: string;
  types?: readonly string[];
  kind?: 'heading' | 'subtotal' | 'total';
  sign?: '+' | '−';
}

// Match the financial statement schemas, including the liability types whose
// account metadata incorrectly marks them as income statement accounts.
export const profitAndLoss: ReportRow[] = [
  { label: 'income', types: [ACCOUNT_TYPE.INCOME], sign: '+' },
  {
    label: 'cost_of_sales',
    types: [ACCOUNT_TYPE.COST_OF_GOODS_SOLD],
    sign: '−',
  },
  { label: 'gross_profit', kind: 'subtotal' },
  { label: 'expenses', types: [ACCOUNT_TYPE.EXPENSE], sign: '−' },
  { label: 'net_operating_income', kind: 'subtotal' },
  { label: 'other_income', types: [ACCOUNT_TYPE.OTHER_INCOME], sign: '+' },
  { label: 'other_expenses', types: [ACCOUNT_TYPE.OTHER_EXPENSE], sign: '−' },
  { label: 'net_income', kind: 'total' },
];

export const balanceSheet: ReportRow[] = [
  { label: 'balance_sheet.assets', kind: 'heading' },
  {
    label: 'balance_sheet.current_assets',
    types: [
      ACCOUNT_TYPE.CASH,
      ACCOUNT_TYPE.BANK,
      ACCOUNT_TYPE.ACCOUNTS_RECEIVABLE,
      ACCOUNT_TYPE.INVENTORY,
      ACCOUNT_TYPE.OTHER_CURRENT_ASSET,
    ],
  },
  { label: 'balance_sheet.fixed_assets', types: [ACCOUNT_TYPE.FIXED_ASSET] },
  {
    label: 'balance_sheet.non_current_assets',
    types: [ACCOUNT_TYPE.NON_CURRENT_ASSET],
  },
  { label: 'balance_sheet.total_assets', kind: 'subtotal' },
  { label: 'balance_sheet.liabilities', kind: 'heading' },
  {
    label: 'balance_sheet.current_liabilities',
    types: [
      ACCOUNT_TYPE.ACCOUNTS_PAYABLE,
      ACCOUNT_TYPE.CREDIT_CARD,
      ACCOUNT_TYPE.TAX_PAYABLE,
      ACCOUNT_TYPE.OTHER_CURRENT_LIABILITY,
    ],
  },
  {
    label: 'balance_sheet.long_term_liabilities',
    types: [ACCOUNT_TYPE.LOGN_TERM_LIABILITY],
  },
  {
    label: 'balance_sheet.non_current_liabilities',
    types: [ACCOUNT_TYPE.NON_CURRENT_LIABILITY],
  },
  {
    label: 'balance_sheet.equity',
    kind: 'heading',
    types: [ACCOUNT_TYPE.EQUITY],
  },
  { label: 'net_income' },
  { label: 'balance_sheet.total_liabilities_and_equity', kind: 'total' },
];

const reportRows = [...profitAndLoss, ...balanceSheet];

/** Explains the highlighted line and the effect of income and expense accounts on equity. */
export function describePlacement(row?: ReportRow) {
  if (!row) {
    return intl.get('accounts.report_guide.select_type');
  }
  const section = intl.get(row.label).toLowerCase();
  if (row.sign === '+') {
    return intl.get('accounts.report_guide.increase', { section });
  }
  if (row.sign === '−') {
    return intl.get('accounts.report_guide.decrease', { section });
  }
  return intl.get('accounts.report_guide.balance', { section });
}

/** Finds the report row to highlight for the selected account type. */
export function findReportRow(accountType: string) {
  return reportRows.find(
    /** Matches the account type to its section in either statement. */
    (row) => row.types?.includes(accountType),
  );
}

/** Returns the account type explanation or the help for a group or total. */
export function getReportRowHelp(row: ReportRow) {
  return row.types?.length === 1
    ? intl.get(`accounts.type_help.${row.types[0]}`)
    : intl.get(
        `accounts.report_help.${row.label.replace('balance_sheet.', '')}`,
      );
}
