import { get } from 'lodash';
import * as accounting from 'accounting';
import { bignumber } from 'mathjs';
import { Currencies } from './currencies';

/**
 * Returns the accounting.js negative format template for the given format name.
 */
const getNegativeFormat = (formatName) => {
  switch (formatName) {
    case 'parentheses':
      return '(%s%v)';
    case 'mines':
      return '-%s%v';
    case 'signAfterSymbol':
      return '%s-%v';
  }
};

/**
 * Returns the currency symbol for the given currency code.
 */
const getCurrencySign = (currencyCode) => {
  return get(Currencies, `${currencyCode}.symbol`);
};

export interface IFormatNumberSettings {
  precision?: number;
  divideOn1000?: boolean;
  excerptZero?: boolean;
  negativeFormat?: string;
  thousand?: string;
  decimal?: string;
  zeroSign?: string;
  money?: boolean;
  currencyCode?: string;
  symbol?: string;
}

/**
 * Formats an amount with the given precision, separators and currency settings.
 */
export const formatNumber = (
  balance,
  {
    precision = 2,
    divideOn1000 = false,
    excerptZero = false,
    negativeFormat = 'mines',
    thousand = ',',
    decimal = '.',
    zeroSign = '',
    money = true,
    currencyCode,
    symbol = '',
  }: IFormatNumberSettings,
) => {
  const formattedSymbol = getCurrencySign(currencyCode);
  const negForamt = getNegativeFormat(negativeFormat);
  const format = '%s%v';

  const parsedBalance = parseFloat(balance);
  // accounting.formatMoney rounds binary floats, so 1.005 becomes 1.00.
  // Round the decimal value half-up first, after applying the optional division.
  let formattedBalance = parsedBalance;

  if (divideOn1000) {
    formattedBalance /= 1000;
  }
  if (Number.isFinite(parsedBalance)) {
    // Native Number#toFixed rejects more than 100 digits, so keep that limit
    // before calling bignumber.toFixed, which would allocate the whole string.
    const normalizedPrecision = Math.round(Math.abs(precision));

    if (normalizedPrecision <= 100) {
      const decimalBalance = divideOn1000 ? bignumber(balance).div(1000) : bignumber(balance);
      formattedBalance = parseFloat(decimalBalance.toFixed(normalizedPrecision));
    }
  }
  return accounting.formatMoney(
    formattedBalance,
    money ? formattedSymbol : symbol ? symbol : '',
    precision,
    thousand,
    decimal,
    {
      pos: format,
      neg: negForamt,
      zero: excerptZero ? zeroSign : format,
    },
  );
};
