// @ts-nocheck
import React from 'react';
import { currencies as Currencies } from '@/constants/currencies';
import { useCurrentOrganizationBaseCurrency } from '@/hooks/query/organization/queries';
import { formattedAmount } from '@/utils';

export function FormatNumber({ value, currency = '', noZero }) {
  return formattedAmount(value, currency, { noZero });
}

export function FormatNumberCell({ value, column: { formatNumber } }) {
  return <FormatNumber value={value} {...formatNumber} />;
}

/**
 * A money amount with the company's base-currency decimals (2 for
 * USD), no symbol. FormatNumber without a currency rounds to whole units.
 */
export function FormatMoney({ value, noZero = false }) {
  const baseCurrency = useCurrentOrganizationBaseCurrency();
  const precision = Currencies[baseCurrency ?? '']?.decimal_digits ?? 2;
  return formattedAmount(value, '', { noZero, precision });
}

export function FormatMoneyCell({ value, column: { formatNumber } }) {
  return <FormatMoney value={value} {...formatNumber} />;
}
