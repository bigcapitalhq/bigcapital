import { Injectable } from '@nestjs/common';
import { escape } from 'lodash';
import { TableSheet } from '../../common/TableSheet';
import { TableSheetPdf } from '../../common/TableSheetPdf';
import { escapeCsvText, mapCellValues } from '../../utils/Table.utils';
import type { ExpensesByCategoryQueryDto } from './ExpensesByCategoryQuery.dto';
import { ExpensesByCategoryTableInjectable } from './ExpensesByCategoryTableInjectable';

const PDF_TABLE_CSS = `
  table .column--amount, table .cell--amount { text-align: right; white-space: nowrap; }
  table .row-type--total td { font-weight: 600; border-top: 1px solid #ececec; }
`;

@Injectable()
export class ExpensesByCategoryExportInjectable {
  constructor(
    private readonly report: ExpensesByCategoryTableInjectable,
    private readonly tableSheetPdf: TableSheetPdf,
  ) {}

  async csv(query: ExpensesByCategoryQueryDto): Promise<string> {
    const { table } = await this.report.table(query);
    const csvTable = mapCellValues(table, ({ key, value }) =>
      key === 'category' ? escapeCsvText(value) : value,
    );
    return new TableSheet(csvTable).convertToCSV();
  }

  async xlsx(query: ExpensesByCategoryQueryDto): Promise<Buffer> {
    const { table, meta } = await this.report.table(query);
    const sheet = new TableSheet(table);
    return sheet.convertToBuffer(sheet.convertToXLSX(meta.sheetName), 'xlsx');
  }

  async pdf(query: ExpensesByCategoryQueryDto): Promise<Buffer> {
    const { table, meta } = await this.report.table(query);
    return this.tableSheetPdf.convertToPdf(
      mapCellValues(table, ({ value }) => escape(value)),
      meta.organizationName,
      meta.sheetName,
      meta.formattedDateRange,
      PDF_TABLE_CSS,
    );
  }
}
