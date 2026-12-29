import { ConflictException, Inject, Injectable } from '@nestjs/common';
import type { Knex } from 'knex';
import { bignumber } from 'mathjs';
import * as moment from 'moment';
import type { QueryBuilder } from 'objection';
import { AccountingBasis } from '@/common/types/AccountingBasis';
import { Features } from '@/common/types/Features';
import { ACCOUNT_TYPE } from '@/constants/accounts';
import { Account } from '../Accounts/models/Account.model';
import { AccountTransaction } from '../Accounts/models/AccountTransaction.model';
import { Customer } from '../Customers/models/Customer';
import { FeaturesManager } from '../Features/FeaturesManager';
import { CreatePaymentReceivedService } from '../PaymentReceived/commands/CreatePaymentReceived.serivce';
import { PaymentReceived } from '../PaymentReceived/models/PaymentReceived';
import { CreateSaleInvoice } from '../SaleInvoices/commands/CreateSaleInvoice.service';
import { SaleInvoice } from '../SaleInvoices/models/SaleInvoice';
import { SaleReceipt } from '../SaleReceipts/models/SaleReceipt';
import type { TenantModelProxy } from '../System/models/TenantBaseModel';
import { TaxRateModel } from '../TaxRates/models/TaxRate.model';
import { TenancyContext } from '../Tenancy/TenancyContext.service';
import { Warehouse } from '../Warehouses/models/Warehouse.model';
import { currencyDecimals, ledgerDecimals } from './ChannelMoney';
import { acceptsPaymentAccount } from './ChannelPayments';
import {
  canPostChannelLine,
  unitPrice,
  validAmount,
  type ChannelSale,
} from './utils/ChannelPosting.utils';

const importedSale = { suppressCustomerNotifications: true };

@Injectable()
export class ChannelPostingService {
  /**
   * Uses the native sales commands in the approving user's tenant context.
   */
  constructor(
    private readonly invoices: CreateSaleInvoice,
    private readonly payments: CreatePaymentReceivedService,
    private readonly tenancy: TenancyContext,
    private readonly features: FeaturesManager,

    @Inject(SaleInvoice.name)
    private readonly saleInvoiceModel: TenantModelProxy<typeof SaleInvoice>,

    @Inject(SaleReceipt.name)
    private readonly saleReceiptModel: TenantModelProxy<typeof SaleReceipt>,

    @Inject(PaymentReceived.name)
    private readonly paymentReceivedModel: TenantModelProxy<
      typeof PaymentReceived
    >,

    @Inject(Warehouse.name)
    private readonly warehouseModel: TenantModelProxy<typeof Warehouse>,

    @Inject(Customer.name)
    private readonly customerModel: TenantModelProxy<typeof Customer>,

    @Inject(Account.name)
    private readonly accountModel: TenantModelProxy<typeof Account>,

    @Inject(TaxRateModel.name)
    private readonly taxRateModel: TenantModelProxy<typeof TaxRateModel>,

    @Inject(AccountTransaction.name)
    private readonly accountTransactionModel: TenantModelProxy<
      typeof AccountTransaction
    >,
  ) {}

  /**
   * Finds existing native references for a whole preview page or one approval.
   */
  async findDuplicateReferences(
    references: string[],
    trx?: Knex.Transaction,
  ): Promise<Set<string>> {
    const duplicates = new Set<string>();
    if (!references.length) return duplicates;

    /**
     * Add matching references without loading the complete document or payment.
     */
    async function collect<
      T extends SaleInvoice | SaleReceipt | PaymentReceived,
    >(query: QueryBuilder<T>) {
      const matches = await query
        .distinct('referenceNo')
        .whereIn('referenceNo', references);
      for (const match of matches) duplicates.add(match.referenceNo);
    }
    await collect(this.saleInvoiceModel().query(trx));
    await collect(this.saleReceiptModel().query(trx));
    await collect(this.paymentReceivedModel().query(trx));
    return duplicates;
  }

  /**
   * Issues and settles one approved sale in the transaction holding its import claim.
   */
  async post(
    sale: ChannelSale,
    trx: Knex.Transaction,
  ): Promise<{ invoiceId: number; paymentId: number }> {
    const { net, tax } = await this.validateSale(sale, trx);
    const date = moment(sale.date, 'YYYY-MM-DD', true).toDate();
    const hasItems = sale.lines.some(
      /**
       * Account-only invoices do not move stock.
       */
      (line) => !!line.itemId,
    );
    let warehouseId: number | undefined;
    if (hasItems && (await this.features.accessible(Features.WAREHOUSES))) {
      const primary = await this.warehouseModel()
        .query(trx)
        .select('id')
        .findOne({ primary: true });
      if (!primary)
        throw new ConflictException(
          'Select a primary warehouse before posting tracked sales.',
        );
      warehouseId = primary.id;
    }
    const invoice = await this.invoices.createSaleInvoice(
      {
        customerId: sale.customerId,
        branchId: sale.branchId,
        warehouseId,
        invoiceDate: date,
        dueDate: date,
        referenceNo: sale.reference,
        delivered: true,
        exchangeRate: 1,
        isInclusiveTax: false,
        discount: 0,
        adjustment: 0,
        entries: sale.lines.map(
          /**
           * Import post-coupon amounts once and let native invoicing move stock for linked items.
           */
          (line, index) => ({
            index: index + 1,
            itemId: line.itemId,
            description: line.description,
            quantity: line.quantity,
            rate: unitPrice(line).toNumber(),
            discount: 0,
            sellAccountId: line.incomeAccountId,
            // Keep mixed taxable and untaxed lines numeric during tax aggregation.
            ...(line.taxRateId
              ? { taxRateId: line.taxRateId }
              : { taxRate: 0 }),
          }),
        ),
      },
      trx,
      importedSale,
    );

    const issued = await this.saleInvoiceModel()
      .query(trx)
      .findById(invoice.id);
    if (
      !issued?.isDelivered ||
      issued.currencyCode !== sale.currency ||
      issued.balance !== net ||
      (issued.taxAmountWithheld ?? 0) !== tax ||
      !bignumber(issued.dueAmount)
        .toDecimalPlaces(ledgerDecimals)
        .eq(sale.total)
    ) {
      throw new ConflictException(
        'The issued invoice differs from the approved sale.',
      );
    }
    // The native validator compares unrounded values, including floating point tails.
    const payment = await this.payments.createPaymentReceived(
      {
        customerId: sale.customerId,
        branchId: sale.branchId,
        paymentDate: sale.date,
        referenceNo: sale.transactionId,
        depositAccountId: sale.clearingAccountId,
        exchangeRate: 1,
        amount: sale.total,
        entries: [{ invoiceId: invoice.id, paymentAmount: issued.dueAmount }],
      },
      trx,
      importedSale,
    );

    await this.verifyPosting(sale, invoice.id, payment.id, trx);
    return { invoiceId: invoice.id, paymentId: payment.id };
  }

  /**
   * Locks the current mappings and rechecks the approved total before issuing anything.
   */
  private async validateSale(sale: ChannelSale, trx: Knex.Transaction) {
    const metadata = await this.tenancy.getTenantMetadata();
    const precision = currencyDecimals(sale.currency);
    if (
      metadata?.baseCurrency !== sale.currency ||
      !sale.reference?.trim() ||
      !sale.transactionId?.trim() ||
      !moment(sale.date, 'YYYY-MM-DD', true).isValid() ||
      !validAmount(sale.total, precision) ||
      !sale.total
    ) {
      throw new ConflictException(
        'Check the sale currency, dates, references and amount.',
      );
    }

    const duplicates = await this.findDuplicateReferences(
      [sale.reference, sale.transactionId],
      trx,
    );
    if (duplicates.size) {
      throw new ConflictException(
        'A sale or payment already has this reference.',
      );
    }

    const customer = await this.customerModel()
      .query(trx)
      .select('id')
      .forUpdate()
      .findOne({
        id: sale.customerId,
        active: true,
        currencyCode: sale.currency,
      });
    if (!customer) throw new ConflictException('Review the customer mapping.');

    const incomeIds = new Set<number>();
    const taxIds = new Set<number>();
    for (const line of sale.lines) {
      incomeIds.add(line.incomeAccountId);
      if (line.taxRateId) taxIds.add(line.taxRateId);
    }
    const accounts = await this.accountModel()
      .query(trx)
      .findByIds([sale.clearingAccountId, ...incomeIds])
      .where({ active: true })
      .forUpdate()
      .select('id', 'accountType', 'currencyCode');

    if (accounts.length !== incomeIds.size + 1) {
      throw new ConflictException('Review the clearing and income accounts.');
    }
    for (const account of accounts) {
      const isClearing = account.id === sale.clearingAccountId;
      const validType = isClearing
        ? acceptsPaymentAccount(sale.paymentKind, account.accountType)
        : [ACCOUNT_TYPE.INCOME, ACCOUNT_TYPE.OTHER_INCOME].includes(
            account.accountType,
          );
      if (!validType || account.currencyCode !== sale.currency) {
        throw new ConflictException(
          'Check the mapped account type and currency.',
        );
      }
    }

    const rates = new Map<number, number>();
    if (taxIds.size) {
      if (!(await this.features.accessible(Features.SALES_TAX))) {
        throw new ConflictException('Sales tax is disabled.');
      }
      const taxes = await this.taxRateModel()
        .query(trx)
        .findByIds([...taxIds])
        .where({ active: true, isCompound: false })
        .whereNull('deletedAt')
        .forUpdate()
        .select('id', 'rate');
      for (const tax of taxes) rates.set(tax.id, Number(tax.rate));
    }

    let net = bignumber(0);
    let tax = bignumber(0);
    for (const line of sale.lines) {
      if (!canPostChannelLine(line, precision, rates.get(line.taxRateId))) {
        throw new ConflictException(
          'Review the line amount, quantity and tax mapping.',
        );
      }
      net = net.plus(line.amount);
      tax = tax.plus(line.tax);
    }
    if (!net.plus(tax).eq(sale.total)) {
      throw new ConflictException(
        'The approved total does not match the invoice lines.',
      );
    }
    return { net: net.toNumber(), tax: tax.toNumber() };
  }

  /**
   * Rejects missing or unbalanced subscriber writes before the caller commits the claim.
   */
  private async verifyPosting(
    sale: ChannelSale,
    invoiceId: number,
    paymentId: number,
    trx: Knex.Transaction,
  ) {
    const invoice = await this.saleInvoiceModel()
      .query(trx)
      .findById(invoiceId)
      .withGraphFetched('taxes');
    const rates = new Set<number>();
    for (const line of sale.lines) {
      if (line.taxRateId) rates.add(line.taxRateId);
    }
    for (const tax of invoice.taxes) rates.delete(tax.taxRateId);
    if (rates.size || invoice.paymentAmount !== sale.total) {
      throw new ConflictException(
        'The invoice is missing tax or payment records.',
      );
    }

    const totals = await this.accountTransactionModel()
      .query(trx)
      .where({ referenceType: 'SaleInvoice', referenceId: invoiceId })
      .orWhere({ referenceType: 'PaymentReceive', referenceId: paymentId })
      .groupBy('referenceType', 'basis')
      .select('referenceType', 'basis')
      .modify('creditDebitSummation');
    const expected = new Set([
      'SaleInvoice:' + AccountingBasis.Accrual,
      'PaymentReceive:' + AccountingBasis.Accrual,
      'PaymentReceive:' + AccountingBasis.Cash,
    ]);
    for (const row of totals) {
      if (
        Number(row.debit) === sale.total &&
        Number(row.credit) === sale.total
      ) {
        expected.delete(row.referenceType + ':' + row.basis);
      }
    }
    if (expected.size) {
      throw new ConflictException(
        'The invoice and payment ledgers did not balance.',
      );
    }
  }
}
