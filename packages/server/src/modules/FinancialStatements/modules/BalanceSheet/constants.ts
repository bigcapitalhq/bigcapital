import {
  statementColumnPdfCss,
  statementSubtotalPdfCss,
} from '../../common/statementPdfStyles';
import * as moment from 'moment';
import { IBalanceSheetQuery } from './BalanceSheet.types';

export const MAP_CONFIG = { childrenPath: 'children', pathFormat: 'array' };

export const DISPLAY_COLUMNS_BY = {
  DATE_PERIODS: 'date_periods',
  TOTAL: 'total',
};

export enum IROW_TYPE {
  AGGREGATE = 'AGGREGATE',
  ACCOUNTS = 'ACCOUNTS',
  ACCOUNT = 'ACCOUNT',
  NET_INCOME = 'NET_INCOME',
  TOTAL = 'TOTAL',
}

export const HtmlTableCustomCss = `
${statementSubtotalPdfCss}
table tr.row-type--total.row-id--assets td,
table tr.row-type--total.row-id--liability-equity td {
  border-bottom: 3px double #000;
}
${statementColumnPdfCss}
`;

export const getBalanceSheetDefaultQuery = (): IBalanceSheetQuery => {
  return {
    displayColumnsType: 'total',
    displayColumnsBy: 'month',

    fromDate: moment().startOf('year').format('YYYY-MM-DD'),
    toDate: moment().format('YYYY-MM-DD'),

    numberFormat: {
      precision: 2,
      divideOn1000: false,
      showZero: false,
      formatMoney: 'total',
      negativeFormat: 'mines',
    },
    noneZero: false,
    noneTransactions: false,

    accountIds: [],

    percentageOfColumn: false,
    percentageOfRow: false,

    previousPeriod: false,
    previousPeriodAmountChange: false,
    previousPeriodPercentageChange: false,

    previousYear: false,
    previousYearAmountChange: false,
    previousYearPercentageChange: false,
  };
};
