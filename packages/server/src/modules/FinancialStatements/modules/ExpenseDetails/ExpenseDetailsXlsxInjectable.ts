import { Injectable } from '@nestjs/common';
import { TableSheet } from '../../common/TableSheet';
import { ExpenseDetailsTableInjectable } from './ExpenseDetailsTableInjectable';
import type { ExpenseDetailsQueryDto } from './ExpenseDetailsQuery.dto';

@Injectable()
export class ExpenseDetailsXlsxInjectable {
  /**
   * Use the report's filtered rows and metadata for the workbook.
   */
  constructor(private readonly report: ExpenseDetailsTableInjectable) {}

  /**
   * Create an Excel workbook with the localized report title.
   */
  public async xlsx(query: ExpenseDetailsQueryDto): Promise<Buffer> {
    const { table, meta } = await this.report.table(query);
    const sheet = new TableSheet(table);
    return sheet.convertToBuffer(sheet.convertToXLSX(meta.sheetName), 'xlsx');
  }
}
