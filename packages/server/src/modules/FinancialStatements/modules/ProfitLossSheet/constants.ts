import {
  statementColumnPdfCss,
  statementSubtotalPdfCss,
} from '../../common/statementPdfStyles';
import { ProfitLossNodeType } from './ProfitLossSheet.types';

export const MAP_CONFIG = { childrenPath: 'children', pathFormat: 'array' };

export const DISPLAY_COLUMNS_BY = {
  DATE_PERIODS: 'date_periods',
  TOTAL: 'total',
};

export enum IROW_TYPE {
  AGGREGATE = 'AGGREGATE',
  ACCOUNTS = 'ACCOUNTS',
  ACCOUNT = 'ACCOUNT',
  TOTAL = 'TOTAL',
}

export const TOTAL_NODE_TYPES = [
  ProfitLossNodeType.ACCOUNTS,
  ProfitLossNodeType.AGGREGATE,
  ProfitLossNodeType.EQUATION,
];

export const HtmlTableCustomCss = `
${statementSubtotalPdfCss}
table tr.row-id--net-income td {
  border-bottom: 3px double #000;
}
${statementColumnPdfCss}
`;
