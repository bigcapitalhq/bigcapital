import { Inject, Injectable } from '@nestjs/common';
import * as moment from 'moment';
import { raw } from 'objection';
import type { Model, QueryBuilder, RawBuilder } from 'objection';
import { Bill } from '../Bills/models/Bill';
import { SaleInvoice } from '../SaleInvoices/models/SaleInvoice';
import type { TenantModelProxy } from '../System/models/TenantBaseModel';
import { TenancyContext } from '../Tenancy/TenancyContext.service';
import { DashboardCacheService } from './DashboardCache.service';
import type { DashboardBalanceSummaryResponseDto } from './dtos/DashboardBalanceSummaryResponse.dto';

interface BalanceTotalsRow {
  total: number | string;
  notYetDue: number | string;
  overdue: number | string;
}

@Injectable()
export class DashboardBalanceSummaryService {
  constructor(
    @Inject(SaleInvoice.name)
    private readonly saleInvoiceModel: TenantModelProxy<typeof SaleInvoice>,
    @Inject(Bill.name)
    private readonly billModel: TenantModelProxy<typeof Bill>,
    private readonly tenancyContext: TenancyContext,
    private readonly cache: DashboardCacheService,
  ) {}

  getReceivables(): Promise<DashboardBalanceSummaryResponseDto> {
    const asDate = moment().format('YYYY-MM-DD');
    return this.cache.remember(`receivables:${asDate}`, () => {
      const invoices = this.saleInvoiceModel()
        .query()
        .modify('delivered')
        .modify('dueInvoices')
        .whereNotNull('customerId');

      return this.getSummary(
        invoices,
        SaleInvoice.dueAmountLocalExpression(),
        asDate,
      );
    });
  }

  getPayables(): Promise<DashboardBalanceSummaryResponseDto> {
    const asDate = moment().format('YYYY-MM-DD');
    return this.cache.remember(`payables:${asDate}`, () => {
      const bills = this.billModel()
        .query()
        .modify('opened')
        .modify('dueBills')
        .whereNotNull('vendorId');

      return this.getSummary(bills, Bill.dueAmountLocalExpression(), asDate);
    });
  }

  private async getSummary<T extends Model>(
    query: QueryBuilder<T>,
    dueAmount: RawBuilder,
    asDate: string,
  ): Promise<DashboardBalanceSummaryResponseDto> {
    const [rows, metadata] = await Promise.all([
      query
        .modify('fromDate', asDate)
        .whereNotNull('dueDate')
        .select(
          raw('COALESCE(SUM(?), 0)', dueAmount).as('total'),
          raw(
            'COALESCE(SUM(CASE WHEN ?? >= ? THEN ? ELSE 0 END), 0)',
            'dueDate',
            asDate,
            dueAmount,
          ).as('notYetDue'),
          raw(
            'COALESCE(SUM(CASE WHEN ?? < ? THEN ? ELSE 0 END), 0)',
            'dueDate',
            asDate,
            dueAmount,
          ).as('overdue'),
        )
        // Both transaction models define `total` as a virtual getter.
        .toKnexQuery<BalanceTotalsRow>(),
      this.tenancyContext.getTenantMetadata(),
    ]);
    const [balance] = rows;

    return {
      total: Number(balance.total),
      notYetDue: Number(balance.notYetDue),
      overdue: Number(balance.overdue),
      currencyCode: metadata.baseCurrency,
      formattedAsDate: moment(asDate).format(metadata.dateFormat),
    };
  }
}
