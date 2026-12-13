import { Injectable } from '@nestjs/common';
import { I18nService } from 'nestjs-i18n';
import { ExpensesByCategoryService } from './ExpensesByCategory.service';
import type { ExpensesByCategoryQueryDto } from './ExpensesByCategoryQuery.dto';
import type {
  ExpensesByCategoryTableResponseDto,
  ExpensesByCategoryTableRowDto,
} from './ExpensesByCategoryResponse.dto';

@Injectable()
export class ExpensesByCategoryTableInjectable {
  constructor(
    private readonly report: ExpensesByCategoryService,
    private readonly i18n: I18nService,
  ) {}

  async table(
    filter: ExpensesByCategoryQueryDto,
  ): Promise<ExpensesByCategoryTableResponseDto> {
    const { data, meta, query } = await this.report.getReport(filter);
    const columns = ['category', 'amount'].map((key, cellIndex) => ({
      key,
      label: this.i18n.t(`expenses_by_category.${key}`),
      cellIndex,
    }));
    const rows = data.categories.map(({ id, category, formattedAmount }) =>
      this.row(`category-${id}`, 'CATEGORY', category, formattedAmount),
    );
    if (rows.length) {
      rows.push(
        this.row(
          'total',
          'TOTAL',
          this.i18n.t('expenses_by_category.total'),
          data.total.formattedAmount,
        ),
      );
    }
    return { table: { columns, rows }, meta, query };
  }

  private row(
    id: string,
    type: 'CATEGORY' | 'TOTAL',
    category: string,
    amount: string,
  ): ExpensesByCategoryTableRowDto {
    return {
      id,
      rowTypes: [type],
      cells: [
        { key: 'category', value: category },
        { key: 'amount', value: amount },
      ],
    };
  }
}
