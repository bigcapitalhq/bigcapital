import { ModelObject } from 'objection';
import { defaultTo, round, sumBy, get } from 'lodash';
import * as moment from 'moment';
import {
  IAgingPeriod,
  IAgingPeriodTotal,
  IAgingAmount,
  IAgingSummaryContact,
  IAgingSummaryQuery,
} from './AgingSummary.types';
import { AgingReport } from './AgingReport';
import { Customer } from '@/modules/Customers/models/Customer';
import { Vendor } from '@/modules/Vendors/models/Vendor';
import { Bill } from '@/modules/Bills/models/Bill';
import { SaleInvoice } from '@/modules/SaleInvoices/models/SaleInvoice';
import { IARAgingSummaryCustomer } from '../ARAgingSummary/ARAgingSummary.types';
import { IFormatNumberSettings } from '../../types/Report.types';

export abstract class AgingSummaryReport extends AgingReport {
  readonly contacts: ModelObject<Customer | Vendor>[];
  readonly agingPeriods: IAgingPeriod[] = [];
  public baseCurrency: string;
  readonly query: IAgingSummaryQuery;
  readonly overdueInvoicesByContactId: Record<
    number,
    Array<ModelObject<Bill> | ModelObject<SaleInvoice>>
  >;
  readonly currentInvoicesByContactId: Record<
    number,
    Array<ModelObject<Bill> | ModelObject<SaleInvoice>>
  >;

  /**
   * Setes initial aging periods to the contact.
   * @return {IAgingPeriodTotal[]}
   */
  protected getInitialAgingPeriodsTotal(): IAgingPeriodTotal[] {
    return this.agingPeriods.map((agingPeriod) => ({
      ...agingPeriod,
      total: this.formatAmount(0),
    }));
  }

  /**
   * Calculates the given contact aging periods.
   * @param {number} contactId - Contact id.
   * @return {IAgingPeriodTotal[]}
   */
  protected getContactAgingPeriods(contactId: number): IAgingPeriodTotal[] {
    const unpaidInvoices = this.getUnpaidInvoicesByContactId(contactId);
    const initialAgingPeriods = this.getInitialAgingPeriodsTotal();
    const asDate = moment(this.query.asDate).startOf('day');

    return unpaidInvoices.reduce(
      (agingPeriods: IAgingPeriodTotal[], unpaidInvoice) => {
        const dueDate = moment(unpaidInvoice.dueDate).startOf('day');
        return this.getContactAgingDueAmount(
          agingPeriods,
          unpaidInvoice.dueAmountLocal,
          asDate.diff(dueDate, 'days'),
        );
      },
      initialAgingPeriods,
    );
  }

  /**
   * Sets the contact aging due amount to the table.
   * @param {IAgingPeriodTotal} agingPeriods - Aging periods.
   * @param {number} dueAmount - Due amount in base currency.
   * @param {number} overdueDays - Overdue days.
   * @return {IAgingPeriodTotal[]}
   */
  protected getContactAgingDueAmount(
    agingPeriods: IAgingPeriodTotal[],
    dueAmount: number,
    overdueDays: number,
  ): IAgingPeriodTotal[] {
    const newAgingPeriods = agingPeriods.map((agingPeriod) => {
      const isInAgingPeriod =
        agingPeriod.beforeDays <= overdueDays &&
        (!agingPeriod.toDays || overdueDays <= agingPeriod.toDays);

      const total: number = isInAgingPeriod
        ? agingPeriod.total.amount + dueAmount
        : agingPeriod.total.amount;

      return {
        ...agingPeriod,
        total: this.formatAmount(total),
      };
    });
    return newAgingPeriods;
  }

  /**
   * Retrieve the aging period total object.
   * @param {number} amount
   * @param {IFormatNumberSettings} settings - Override the format number settings.
   * @return {IAgingAmount}
   */
  protected formatAmount(
    amount: number,
    settings: IFormatNumberSettings = {},
  ): IAgingAmount {
    return {
      amount,
      formattedAmount: this.formatNumber(amount, settings),
      currencyCode: this.baseCurrency,
    };
  }

  /**
   * Retrieve the aging period total object.
   * @param {number} amount
   * @param {IFormatNumberSettings} settings - Override the format number settings.
   * @return {IAgingPeriodTotal}
   */
  protected formatTotalAmount(
    amount: number,
    settings: IFormatNumberSettings = {},
  ): IAgingAmount {
    return this.formatAmount(amount, {
      money: true,
      excerptZero: false,
      ...settings,
    });
  }

  /**
   * Calculates the total of the aging period by the given index.
   * @param {number} index
   * @return {number}
   */
  protected getTotalAgingPeriodByIndex(
    contactsAgingPeriods: any,
    index: number,
  ): number {
    return this.contacts.reduce((acc, _contact) => {
      const totalPeriod = contactsAgingPeriods[index]
        ? contactsAgingPeriods[index].total
        : 0;

      return acc + totalPeriod;
    }, 0);
  }

  /**
   * Retrieve the due invoices by the given contact id.
   * @param  {number} contactId -
   * @return {(ISaleInvoice | IBill)[]}
   */
  protected getUnpaidInvoicesByContactId(
    contactId: number,
  ): (ModelObject<SaleInvoice> | ModelObject<Bill>)[] {
    return defaultTo(this.overdueInvoicesByContactId[contactId], []);
  }

  /**
   * Retrieve total aging periods of the report.
   * @return {(IAgingPeriodTotal & IAgingPeriod)[]}
   */
  protected getTotalAgingPeriods(
    contactsAgingPeriods: IARAgingSummaryCustomer[],
  ): IAgingPeriodTotal[] {
    return this.agingPeriods.map((agingPeriod, index) => {
      const total = sumBy(
        contactsAgingPeriods,
        (summary: IARAgingSummaryCustomer) => {
          const aging = summary.aging[index];

          if (!aging) {
            return 0;
          }
          return aging.total.amount;
        },
      );

      return {
        ...agingPeriod,
        total: this.formatTotalAmount(total),
      };
    });
  }

  /**
   * Retrieve the current invoices by the given contact id.
   * @param {number} contactId - Specific contact id.
   * @return {(ISaleInvoice | IBill)[]}
   */
  protected getCurrentInvoicesByContactId(
    contactId: number,
  ): (ModelObject<SaleInvoice> | ModelObject<Bill>)[] {
    return get(this.currentInvoicesByContactId, contactId, []);
  }

  /**
   * Retrieve the contact total due amount.
   * @param {number} contactId - Specific contact id.
   * @return {number}
   */
  protected getContactCurrentTotal(contactId: number): number {
    const currentInvoices = this.getCurrentInvoicesByContactId(contactId);
    return sumBy(currentInvoices, (invoice) => invoice.dueAmountLocal);
  }

  /**
   * Retrieve to total sumation of the given contacts summeries sections.
   * @param {IARAgingSummaryCustomer[]} contactsSections -
   * @return {number}
   */
  protected getTotalCurrent(contactsSummaries: IAgingSummaryContact[]): number {
    return sumBy(contactsSummaries, (summary) => summary.current.amount);
  }

  /**
   * Retrieve the total of the given aging periods.
   * @param {IAgingPeriodTotal[]} agingPeriods
   * @return {number}
   */
  protected getAgingPeriodsTotal(agingPeriods: IAgingPeriodTotal[]): number {
    return sumBy(agingPeriods, (period) => period.total.amount);
  }

  /**
   * Retrieve total of contacts totals.
   * @param {IAgingSummaryContact[]} contactsSummaries
   */
  protected getTotalContactsTotals(
    contactsSummaries: IAgingSummaryContact[],
  ): number {
    return sumBy(contactsSummaries, (summary) => summary.total.amount);
  }

  /**
   * Determines whether an amount is non-zero at monetary precision (at least
   * 3 decimal places, matching ledger storage precision, so reduced display
   * precision like whole-dollar formatting does not drop real balances).
   * @param {number} amount
   * @return {boolean}
   */
  protected isNonZeroAmount(amount: number): boolean {
    const precision = Math.max(this.numberFormat?.precision ?? 2, 3);
    return round(amount, precision) !== 0;
  }
}
