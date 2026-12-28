import { BadRequestException, Injectable } from '@nestjs/common';
import * as A from 'fp-ts/Array';
import { pipe } from 'fp-ts/function';
import { I18nService } from 'nestjs-i18n';
import { getTransactionTypeLabel } from '@/modules/BankingTransactions/utils';
import { AccountingBasisService } from '../../common/AccountingBasisService';
import { FinancialSheetMeta } from '../../common/FinancialSheetMeta';
import { ExpenseDetailsRepository } from './ExpenseDetailsRepository';
import type { ExpenseDetailsQueryDto } from './ExpenseDetailsQuery.dto';
import type { ExpenseDetailsResponseDto } from './ExpenseDetailsResponse.dto';
import { formatExpenseDate, toExpenseEntry } from './_utils';

@Injectable()
export class ExpenseDetailsService {
  /**
   * Connect the expense repository to the organization's reporting settings.
   */
  constructor(
    private readonly repository: ExpenseDetailsRepository,
    private readonly accountingBasis: AccountingBasisService,
    private readonly sheetMeta: FinancialSheetMeta,
    private readonly i18n: I18nService,
  ) {}

  /**
   * Load filtered expenses, available transaction types and report metadata.
   */
  public async getReport(
    query: ExpenseDetailsQueryDto,
  ): Promise<ExpenseDetailsResponseDto> {
    const { fromDate, toDate } = query;
    if (fromDate && toDate && fromDate > toDate) {
      throw new BadRequestException(
        this.i18n.t('expense_details.invalid_range'),
      );
    }

    const basis = await this.accountingBasis.getOrganizationBasis();
    const [entries, types, meta] = await Promise.all([
      this.repository.getEntries({ ...query, basis }),
      this.repository.getTransactionTypes(basis),
      this.sheetMeta.meta(),
    ]);
    const dateFormat = meta.dateFormat || 'DD MMM YYYY';

    return {
      query,
      data: pipe(entries, A.map(toExpenseEntry)),
      transactionTypes: pipe(
        types,
        A.map((value) => {
          const key = getTransactionTypeLabel(value);
          return { value, label: key ? this.i18n.t(key) : value };
        }),
        (options) => options.sort((a, b) => a.label.localeCompare(b.label)),
      ),
      meta: {
        ...meta,
        dateFormat,
        sheetName: this.i18n.t('expense_details.sheet_name'),
        formattedDateRange: this.formatDateRange(query, dateFormat),
      },
    };
  }

  /**
   * Describe the selected period, including open-ended and unfiltered ranges.
   */
  private formatDateRange(
    { fromDate, toDate }: ExpenseDetailsQueryDto,
    format: string,
  ): string {
    const args = {
      fromDate: fromDate && formatExpenseDate(fromDate, format),
      toDate: toDate && formatExpenseDate(toDate, format),
    };
    if (fromDate && toDate)
      return this.i18n.t('expense_details.date_range', { args });
    if (fromDate) return this.i18n.t('expense_details.from_date', { args });
    if (toDate) return this.i18n.t('expense_details.to_date', { args });
    return this.i18n.t('expense_details.all_dates');
  }
}
