import { Injectable } from '@nestjs/common';
import { escape } from 'lodash';
import { TableSheetPdf } from '../../common/TableSheetPdf';
import { mapFlatTableCells } from '../../utils/Table.utils';
import { ExpenseDetailsTableInjectable } from './ExpenseDetailsTableInjectable';
import type { ExpenseDetailsQueryDto } from './ExpenseDetailsQuery.dto';
import { EXPENSE_DETAILS_PDF_CSS } from './_constants';

@Injectable()
export class ExpenseDetailsPdfInjectable {
  /**
   * Connect the expense table to the financial report PDF renderer.
   */
  constructor(
    private readonly report: ExpenseDetailsTableInjectable,
    private readonly tableSheetPdf: TableSheetPdf,
  ) {}

  /**
   * Render the expense table and selected date range as a PDF.
   */
  public async pdf(query: ExpenseDetailsQueryDto): Promise<Buffer> {
    const { table, meta } = await this.report.table(query);
    return this.tableSheetPdf.convertToPdf(
      mapFlatTableCells(table, ({ value }) => escape(value)),
      meta.organizationName,
      meta.sheetName,
      meta.formattedDateRange,
      EXPENSE_DETAILS_PDF_CSS,
    );
  }
}
