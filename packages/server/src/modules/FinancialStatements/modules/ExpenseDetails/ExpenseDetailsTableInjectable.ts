import { Injectable } from '@nestjs/common';
import { I18nService } from 'nestjs-i18n';
import { ExpenseDetailsService } from './ExpenseDetails.service';
import { ExpenseDetailsTable } from './ExpenseDetailsTable';
import type { ExpenseDetailsQueryDto } from './ExpenseDetailsQuery.dto';
import type { ExpenseDetailsTableResponseDto } from './ExpenseDetailsResponse.dto';

@Injectable()
export class ExpenseDetailsTableInjectable {
  /**
   * Provide the report data and translations used to build the table.
   */
  constructor(
    private readonly report: ExpenseDetailsService,
    private readonly i18n: I18nService,
  ) {}

  /**
   * Assemble the localized table, filter options and report metadata.
   */
  public async table(
    query: ExpenseDetailsQueryDto,
  ): Promise<ExpenseDetailsTableResponseDto> {
    const report = await this.report.getReport(query);
    const table = new ExpenseDetailsTable(report, this.i18n);
    return {
      query,
      meta: report.meta,
      transactionTypes: report.transactionTypes,
      table: {
        columns: table.tableColumns(),
        rows: table.tableRows(),
      },
    };
  }
}
