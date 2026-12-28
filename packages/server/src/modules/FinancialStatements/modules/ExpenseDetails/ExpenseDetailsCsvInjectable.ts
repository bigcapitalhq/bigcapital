import { Injectable } from '@nestjs/common';
import { TableSheet } from '../../common/TableSheet';
import { escapeCsvText, mapFlatTableCells } from '../../utils/Table.utils';
import { ExpenseDetailsTableInjectable } from './ExpenseDetailsTableInjectable';
import type { ExpenseDetailsQueryDto } from './ExpenseDetailsQuery.dto';

@Injectable()
export class ExpenseDetailsCsvInjectable {
  /**
   * Use the report's filtered rows and localized headers for CSV output.
   */
  constructor(private readonly report: ExpenseDetailsTableInjectable) {}

  /**
   * Escape spreadsheet formulas in text cells while preserving signed amounts.
   */
  public async csv(query: ExpenseDetailsQueryDto): Promise<string> {
    const { table } = await this.report.table(query);
    const csvTable = mapFlatTableCells(table, ({ key, value }) =>
      key === 'amount' ? value : escapeCsvText(value),
    );
    return new TableSheet(csvTable).convertToCSV();
  }
}
