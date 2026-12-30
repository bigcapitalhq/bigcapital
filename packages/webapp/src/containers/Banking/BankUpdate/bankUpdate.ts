import intl from 'react-intl-universal';
import type { BankUpdateReviewDto, BankUpdateRowDto } from '@bigcapital/sdk-ts';
import { ACCOUNT_TYPE } from '@/constants/accountTypes';

const bankAmountScale = 1000;
const transferTypes = [
  ACCOUNT_TYPE.CASH,
  ACCOUNT_TYPE.BANK,
  ACCOUNT_TYPE.CREDIT_CARD,
];

/** Keep the account label and picker restrictions together for each category. */
export const categoryAccounts: Record<
  string,
  { label: string; types: string[] }
> = {
  other_expense: {
    label: 'cash_flow_transaction.label_expense_account',
    types: [
      ACCOUNT_TYPE.EXPENSE,
      ACCOUNT_TYPE.OTHER_EXPENSE,
      ACCOUNT_TYPE.COST_OF_GOODS_SOLD,
    ],
  },
  other_income: {
    label: 'cash_flow_transaction.other_income_account',
    types: [ACCOUNT_TYPE.INCOME, ACCOUNT_TYPE.OTHER_INCOME],
  },
  owner_drawing: {
    label: 'cash_flow_transaction.label_equity_account',
    types: [ACCOUNT_TYPE.EQUITY],
  },
  owner_contribution: {
    label: 'cash_flow_transaction.label_equity_account',
    types: [ACCOUNT_TYPE.EQUITY],
  },
  transfer_to_account: {
    label: 'cash_flow_transaction.label_transfer_to_account',
    types: transferTypes,
  },
  transfer_from_account: {
    label: 'cash_flow_transaction.label_transfer_from_account',
    types: transferTypes,
  },
};

/** Read bank correction labels in the current dashboard language. */
export function t(key: string, values?: Record<string, string | number>) {
  return intl.get('banking.update.' + key, values);
}

/** Display the full precision of a signed bank amount with its currency. */
export function formatBankAmount(amount: number, currency?: string | null) {
  const value = Number(amount).toLocaleString(
    intl.getInitOptions().currentLocale,
    {
      minimumFractionDigits: 2,
      maximumFractionDigits: 3,
    },
  );
  return currency ? `${value} ${currency}` : value;
}

/** Sum in thousandths to match the bank feed's decimal precision. */
function bankUnits(amount: number) {
  return Math.round(amount * bankAmountScale);
}

/** Keep the signed difference in bank units alongside its localized display value. */
function formatBankDifference(units: number, currency?: string | null) {
  const difference = units / bankAmountScale;
  return {
    amount: difference,
    formatted:
      (difference > 0 ? '+' : '') + formatBankAmount(difference, currency),
  };
}

/** Use the same comparison rules for a single correction and each row of a group. */
export function compareBankRow({
  update,
  amount,
  currencyCode,
  date,
}: BankUpdateRowDto) {
  const latest = update && !update.removed ? update : null;
  const dateChanged = !!latest && latest.date !== date;
  const sameCurrency = latest?.currencyCode === currencyCode;
  const dateOnly = dateChanged && sameCurrency && latest?.amount === amount;
  const difference =
    latest && sameCurrency && latest.amount !== amount
      ? formatBankDifference(
          bankUnits(latest.amount) - bankUnits(amount),
          currencyCode,
        )
      : null;
  return { dateChanged, dateOnly, difference };
}

/** Apply only outstanding updates to the preview and retain previously acknowledged amounts. */
export function previewBankUpdate({ posting, rows }: BankUpdateReviewDto) {
  const versions: string[] = [];
  let removed = 0;
  let total = 0;
  let original = 0;
  let date = posting.date.slice(0, 10);
  const currencies = new Set<string>();
  for (const row of rows) {
    original += bankUnits(row.amount);
    const update = row.update?.resolved ? null : row.update;
    if (update) {
      versions.push(update.version);
      if (update.removed) {
        removed++;
        continue;
      }
      if (rows.length === 1 && date === row.date.slice(0, 10)) {
        date = update.date.slice(0, 10);
      }
    }
    const currency =
      update?.currencyCode ?? row.currencyCode ?? posting.currencyCode;
    if (currency) currencies.add(currency);
    total += bankUnits(update?.amount ?? row.amount);
  }
  const allRemoved = removed === rows.length;
  const originalCurrency = posting.currencyCode ?? rows[0]?.currencyCode;
  const [currency = originalCurrency] = currencies;
  const sameCurrency = currencies.size <= 1 && originalCurrency === currency;
  return {
    date,
    versions,
    removed,
    allRemoved,
    isDeposit: total > 0,
    original: formatBankAmount(original / bankAmountScale, originalCurrency),
    difference: sameCurrency
      ? formatBankDifference(total - original, currency)
      : null,
    proposed:
      currencies.size > 1
        ? t('mixed')
        : formatBankAmount(total / bankAmountScale, currency),
  };
}
