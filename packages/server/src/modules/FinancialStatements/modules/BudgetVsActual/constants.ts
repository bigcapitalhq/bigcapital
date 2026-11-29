export enum BUDGET_VS_ACTUAL_ROW_TYPE {
  ACCOUNT = 'ACCOUNT',
  TOTAL = 'TOTAL',
}

export const HtmlTableCustomCss = `
table tr.row-type--total td{
  font-weight: 600;
}
table tr td:not(:first-child) {
  border-left: 1px solid #ececec;
}
table tr td {
  text-align: right;
}
table tr td:first-child {
  text-align: left;
}
table tr:last-child td {
  border-bottom: 1px solid #ececec; 
}
`;
