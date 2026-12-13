import { BadRequestException, Injectable } from '@nestjs/common';
import * as moment from 'moment';
import { I18nContext, I18nService } from 'nestjs-i18n';
import { AccountingBasisService } from '../../common/AccountingBasisService';
import { FinancialSheetMeta } from '../../common/FinancialSheetMeta';
import { ExpensesByCategory } from './ExpensesByCategory';
import type { ExpensesByCategoryQueryDto } from './ExpensesByCategoryQuery.dto';
import { ExpensesByCategoryRepository } from './ExpensesByCategoryRepository';
import type { ExpensesByCategoryResponseDto } from './ExpensesByCategoryResponse.dto';

@Injectable()
export class ExpensesByCategoryService {
  constructor(
    private readonly repository: ExpensesByCategoryRepository,
    private readonly accountingBasis: AccountingBasisService,
    private readonly sheetMeta: FinancialSheetMeta,
    private readonly i18n: I18nService,
  ) {}

  async getReport(
    query: ExpensesByCategoryQueryDto,
  ): Promise<ExpensesByCategoryResponseDto> {
    const { fromDate, toDate } = query;
    if (fromDate && toDate && fromDate > toDate) {
      throw new BadRequestException(
        this.i18n.t('expenses_by_category.invalid_range'),
      );
    }

    const [meta, basis] = await Promise.all([
      this.sheetMeta.meta(),
      this.accountingBasis.getOrganizationBasis(),
    ]);
    const balances = await this.repository.getCategoryTotals(query, basis);
    const sheet = new ExpensesByCategory(meta.baseCurrency);

    return {
      data: sheet.reportData(balances),
      query: { ...query, basis },
      meta: {
        ...meta,
        sheetName: this.i18n.t('expenses_by_category.sheet_name'),
        formattedDateRange: this.formatDateRange(query, meta.dateFormat),
      },
    };
  }

  private formatDateRange(
    { fromDate, toDate }: ExpensesByCategoryQueryDto,
    dateFormat: string,
  ): string {
    const locale = I18nContext.current()?.lang === 'ar' ? 'ar-ly' : 'en';
    const format = (date: string) =>
      moment(date)
        .locale(locale)
        .format(dateFormat || 'DD MMM YYYY');
    const args = {
      fromDate: fromDate && format(fromDate),
      toDate: toDate && format(toDate),
    };
    if (fromDate && toDate)
      return this.i18n.t('expenses_by_category.date_range', { args });
    if (fromDate)
      return this.i18n.t('expenses_by_category.from_date', { args });
    if (toDate) return this.i18n.t('expenses_by_category.to_date', { args });
    return this.i18n.t('expenses_by_category.all_dates');
  }
}
