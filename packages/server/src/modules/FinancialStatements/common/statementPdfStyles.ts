/** Shared subtotal treatment for printed financial statements. */
export const statementSubtotalPdfCss = `
table tr.row-type--total td {
  font-weight: 600;
  border-top: 1px solid #bbb;
  color: #000;
}
`;

/** Sizing and alignment for the standard statement and comparison columns. */
export const statementColumnPdfCss = `
table .column--name,
table .cell--name {
  width: 400px;
}

table .column--total {
  width: 25%;
}

table td.cell--total,
table td[class*="cell--previous_"],
table td.cell--percentage_row,
table td.cell--percentage_column,
table td.cell--percentage_of_row,
table td.cell--percentage_of_column,
table td[class*="cell--percentage_"],
table td[class*="cell--date-range"],
table .column--total,
table [class*="column--previous_"],
table .column--percentage_row,
table .column--percentage_column,
table .column--percentage_of_row,
table .column--percentage_of_column,
table [class*="column--date-range"] {
  text-align: right;
}
`;
