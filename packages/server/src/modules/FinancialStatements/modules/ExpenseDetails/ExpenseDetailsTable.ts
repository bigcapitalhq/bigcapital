import * as A from 'fp-ts/Array';
import { flow, pipe } from 'fp-ts/function';
import type { I18nService } from 'nestjs-i18n';
import { Currencies } from '@/utils/currencies';
import { FinancialSheet } from '../../common/FinancialSheet';
import { FinancialTable } from '../../common/FinancialTable';
import type { ExpenseDetailsColumnKey } from '../../common/constants/tableColumnKeys';
import type {
  ExpenseDetailsEntryDto,
  ExpenseDetailsResponseDto,
  ExpenseDetailsTableColumnDto,
  ExpenseDetailsTableRowDto,
} from './ExpenseDetailsResponse.dto';
import { EXPENSE_COLUMNS } from './_constants';
import { expenseCells, formatExpenseDate, sumExpenseAmounts } from './_utils';

export class ExpenseDetailsTable extends FinancialTable(FinancialSheet) {
  private readonly labels: Map<string, string>;

  /**
   * Set the currency, date format and localized transaction labels.
   */
  constructor(
    private readonly report: ExpenseDetailsResponseDto,
    readonly i18n: I18nService,
  ) {
    super();
    this.baseCurrency = report.meta.baseCurrency;
    this.dateFormat = report.meta.dateFormat;
    this.labels = new Map(
      report.transactionTypes.map(({ value, label }) => [value, label]),
    );
  }

  /**
   * Build the localized column headers in display order.
   */
  public tableColumns(): ExpenseDetailsTableColumnDto[] {
    return EXPENSE_COLUMNS.map((key, cellIndex) => ({
      key,
      cellIndex,
      label: this.i18n.t(`expense_details.${key}`),
    }));
  }

  /**
   * Format an amount with the base currency's decimal precision.
   */
  private formatAmount(amount: number) {
    return this.formatTotalNumber(amount, {
      precision: Currencies[this.baseCurrency]?.decimal_digits,
    });
  }

  /**
   * Prepare the display values for a single expense entry.
   */
  private readonly formatEntry = (entry: ExpenseDetailsEntryDto) => {
    const values: Record<ExpenseDetailsColumnKey, string> = {
      date: formatExpenseDate(entry.date, this.dateFormat),
      transactionType:
        this.labels.get(entry.transactionType) ?? entry.transactionType,
      transactionNumber: entry.transactionNumber || `#${entry.referenceId}`,
      referenceNumber: entry.referenceNumber ?? '',
      category: entry.category,
      paidThrough: entry.paidThrough ?? '',
      amount: this.formatAmount(entry.amount),
    };
    return { entry, values };
  };

  /**
   * Attach the source transaction reference to the formatted row.
   */
  private readonly toRow = ({
    entry,
    values,
  }: ReturnType<typeof this.formatEntry>): ExpenseDetailsTableRowDto => ({
    id: `entry-${entry.id}`,
    rowTypes: ['TRANSACTION'],
    meta: {
      referenceId: entry.referenceId,
      referenceType: entry.referenceType,
    },
    cells: expenseCells(values),
  });

  /**
   * Build the final row with the net amount of the filtered expenses.
   */
  private totalRow(): ExpenseDetailsTableRowDto {
    return {
      id: 'total',
      rowTypes: ['TOTAL'],
      cells: expenseCells({
        date: this.i18n.t('expense_details.total'),
        amount: this.formatAmount(sumExpenseAmounts(this.report.data)),
      }),
    };
  }

  /**
   * Append a total only when the report contains transactions.
   */
  public tableRows(): ExpenseDetailsTableRowDto[] {
    if (this.report.data.length === 0) return [];

    return pipe(
      this.report.data,
      A.map(flow(this.formatEntry, this.toRow)),
      A.append(this.totalRow()),
    );
  }
}
