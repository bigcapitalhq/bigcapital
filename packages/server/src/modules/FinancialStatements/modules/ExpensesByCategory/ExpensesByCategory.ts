import { bignumber } from 'mathjs';
import { Currencies } from '@/utils/currencies';
import { FinancialSheet } from '../../common/FinancialSheet';
import type { ExpenseCategoryBalance } from './ExpensesByCategoryRepository';
import type { ExpensesByCategoryDataDto } from './ExpensesByCategoryResponse.dto';

export class ExpensesByCategory extends FinancialSheet {
  constructor(baseCurrency: string) {
    super();
    this.baseCurrency = baseCurrency;
    this.numberFormat = {
      ...this.numberFormat,
      precision: Currencies[baseCurrency]?.decimal_digits ?? 2,
      formatMoney: 'always',
      showZero: true,
    };
  }

  reportData(balances: ExpenseCategoryBalance[]): ExpensesByCategoryDataDto {
    const categories = balances.map(({ id, category, amount }) => ({
      id,
      category,
      ...this.getAmountMeta(Number(amount)),
    }));
    const total = balances.reduce(
      (sum, { amount }) => sum.plus(amount),
      bignumber(0),
    );
    return { categories, total: this.getTotalAmountMeta(total.toNumber()) };
  }
}
