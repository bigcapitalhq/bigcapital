import { I18nContext } from 'nestjs-i18n';
import { Transformer } from '@/modules/Transformer/Transformer';
import { Currencies } from '@/utils/currencies';
import type {
  DashboardCashBalancePointDto,
  DashboardCashFlowResponseDto,
} from './dtos/DashboardCashFlowResponse.dto';

type CashBalance = Pick<DashboardCashBalancePointDto, 'date' | 'balance'>;

export type CashFlowTotals = Pick<
  DashboardCashFlowResponseDto,
  'fromDate' | 'toDate' | 'openingBalance' | 'cashIn' | 'cashOut' | 'netChange'
> & { history: CashBalance[] };

class DashboardCashBalancePointTransformer extends Transformer<CashBalance> {
  private readonly locale =
    I18nContext.current()?.lang === 'ar' ? 'ar-ly' : 'en';

  public includeAttributes = (): string[] => [
    'formattedAxisDate',
    'formattedDate',
    'formattedBalance',
  ];

  protected formattedAxisDate(point: CashBalance): string {
    const format = this.locale === 'ar-ly' ? 'D MMM' : 'MMM D';
    return this.formatDate(point.date, format, this.locale);
  }

  protected formattedDate(point: CashBalance): string {
    return this.formatDate(point.date, 'll', this.locale);
  }

  protected formattedBalance(point: CashBalance): string {
    const { baseCurrency } = this.context.organization;
    return this.formatMoney(point.balance, {
      precision: Currencies[baseCurrency]?.decimal_digits ?? 0,
      negativeFormat: 'signAfterSymbol',
    });
  }
}

export class DashboardCashFlowTransformer extends Transformer<CashFlowTotals> {
  public includeAttributes = (): string[] => [
    'currencyCode',
    'formattedFromDate',
    'formattedToDate',
    'openingBalancePoint',
    'history',
  ];

  protected currencyCode(): string {
    return this.context.organization.baseCurrency;
  }

  protected formattedFromDate(totals: CashFlowTotals): string {
    return this.formatDate(totals.fromDate);
  }

  protected formattedToDate(totals: CashFlowTotals): string {
    return this.formatDate(totals.toDate);
  }

  protected openingBalancePoint(
    totals: CashFlowTotals,
  ): DashboardCashBalancePointDto {
    return this.item(
      { date: totals.fromDate, balance: totals.openingBalance },
      new DashboardCashBalancePointTransformer(),
    );
  }

  protected history(totals: CashFlowTotals): DashboardCashBalancePointDto[] {
    return this.item(
      totals.history,
      new DashboardCashBalancePointTransformer(),
    );
  }
}
