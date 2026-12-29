import { AcceptType } from '@/constants/accept-type';
import { ACCOUNT_ROOT_TYPE } from '@/constants/accounts';
import { AccountTypesUtils } from '@/libs/accounts-utils/AccountTypesUtils';
import { EXPENSE_DETAILS_COLUMN_KEYS } from '../../common/constants/tableColumnKeys';
import { statementSubtotalPdfCss } from '../../common/statementPdfStyles';

export const EXPENSE_ACCOUNTS = AccountTypesUtils.getTypesByRootType(
  ACCOUNT_ROOT_TYPE.EXPENSE,
).map(({ key }) => key);

export const EXPENSE_COLUMNS = Object.values(EXPENSE_DETAILS_COLUMN_KEYS);

export const EXPENSE_DETAILS_PDF_CSS = `
${statementSubtotalPdfCss}
table tr.row-type--total td {
  border-bottom: 3px double #000;
}
table .column--amount,
table .cell--amount {
  text-align: right;
  white-space: nowrap;
}
`;

export const CSV_CONTENT_TYPE = 'text/csv';
export const XLSX_CONTENT_TYPE =
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
export const RESPONSE_TYPES = [
  AcceptType.ApplicationJson,
  AcceptType.ApplicationJsonTable,
  AcceptType.ApplicationCsv,
  CSV_CONTENT_TYPE,
  AcceptType.ApplicationXlsx,
  XLSX_CONTENT_TYPE,
  AcceptType.ApplicationPdf,
];
