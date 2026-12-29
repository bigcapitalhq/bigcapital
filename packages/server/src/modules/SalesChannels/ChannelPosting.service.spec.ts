import knex, { type Knex } from 'knex';
import { knexSnakeCaseMappers, type Model } from 'objection';
import { ConflictException } from '@nestjs/common';
import { BaseQueryBuilder } from '@/models/Model';
import { Account } from '../Accounts/models/Account.model';
import { AccountTransaction } from '../Accounts/models/AccountTransaction.model';
import { Customer } from '../Customers/models/Customer';
import { PaymentReceived } from '../PaymentReceived/models/PaymentReceived';
import { SaleInvoice } from '../SaleInvoices/models/SaleInvoice';
import { SaleReceipt } from '../SaleReceipts/models/SaleReceipt';
import { TaxRateModel } from '../TaxRates/models/TaxRate.model';
import { Warehouse } from '../Warehouses/models/Warehouse.model';
import { SaleInvoiceSmsNotificationSubscriber } from '../SaleInvoices/subscribers/SaleInvoiceSmsNotificationSubscriber';
import { PaymentReceivedSmsNotificationSubscriber } from '../PaymentReceived/subscribers/PaymentReceivedSmsNotificationSubscriber';
import { ChannelPostingService } from './ChannelPosting.service';
import {
  canPostChannelLine,
  type ChannelSale,
} from './utils/ChannelPosting.utils';

const sale: ChannelSale = {
  customerId: 42,
  branchId: 2,
  clearingAccountId: 101,
  paymentKind: 'clearing',
  currency: 'USD',
  date: '2026-07-15',
  reference: 'Store:1:123',
  transactionId: 'pay_90',
  total: 110,
  lines: [
    {
      description: 'Merchandise',
      quantity: 2,
      amount: 90,
      tax: 9,
      taxRateId: 3,
      incomeAccountId: 102,
    },
    {
      description: 'Shipping',
      quantity: 1,
      amount: 10,
      tax: 1,
      taxRateId: 3,
      incomeAccountId: 103,
    },
  ],
};

const config = {
  client: 'mysql2',
  ...knexSnakeCaseMappers({ upperCase: true }),
};
const db = knex(config);
// A separate builder makes a missing transaction observable even on tenant-bound models.
const trx = knex(config) as Knex.Transaction;

/** Releases both connectionless query builders after the suite. */
afterAll(async () => {
  await Promise.all([db.destroy(), trx.destroy()]);
});

/**
 * Builds an isolated tenant transaction with the expected result of each native subscriber.
 */
function setup(expectedConnection: Knex = trx) {
  const invoices = {
    createSaleInvoice: jest.fn().mockResolvedValue({ id: 12 }),
  };
  const payments = {
    createPaymentReceived: jest.fn().mockResolvedValue({ id: 13 }),
  };
  const features = { accessible: jest.fn().mockResolvedValue(true) };
  const tenancy = {
    getTenantMetadata: jest.fn().mockResolvedValue({ baseCurrency: 'USD' }),
  };

  const paid = { paymentAmount: 110, taxes: [{ taxRateId: 3 }] };
  const issued = {
    isDelivered: true,
    dueAmount: 110,
    balance: 100,
    taxAmountWithheld: 10,
    currencyCode: 'USD',
  };
  /** Imitates the tenant query results for mappings and the post-write integrity checks. */
  const rows = {
    invoices: [] as { referenceNo: string }[],
    receipts: [] as { referenceNo: string }[],
    payments: [] as { referenceNo: string }[],
    customer: { id: 42 },
    warehouse: { id: 9 },
    accounts: [
      { id: 101, accountType: 'bank', currencyCode: 'USD' },
      { id: 102, accountType: 'income', currencyCode: 'USD' },
      { id: 103, accountType: 'other-income', currencyCode: 'USD' },
    ],
    taxRates: [{ id: 3, rate: 10 }],
    transactions: [
      {
        referenceType: 'SaleInvoice',
        basis: 'accrual',
        credit: 110,
        debit: 110,
      },
      {
        referenceType: 'PaymentReceive',
        basis: 'accrual',
        credit: 110,
        debit: 110,
      },
      {
        referenceType: 'PaymentReceive',
        basis: 'cash',
        credit: 110,
        debit: 110,
      },
    ],
  };

  const queries: Knex.Sql[] = [];
  jest.spyOn(BaseQueryBuilder.prototype, 'execute').mockImplementation(
    /**
     * Compile the real tenant queries and supply the expected subscriber results in memory.
     */
    async function (this: BaseQueryBuilder<Model>) {
      expect(this.knex()).toBe(expectedConnection);
      queries.push(this.toKnexQuery().toSQL());
      switch (this.modelClass()) {
        case Customer.bindKnex(db):
          return rows.customer;
        case Account.bindKnex(db):
          return rows.accounts;
        case TaxRateModel.bindKnex(db):
          return rows.taxRates;
        case Warehouse.bindKnex(db):
          return rows.warehouse;
        case AccountTransaction.bindKnex(db):
          return rows.transactions;
        case SaleInvoice.bindKnex(db):
          if (this.hasWithGraph()) return paid;
          return this.has('findById') ? issued : rows.invoices;
        case SaleReceipt.bindKnex(db):
          return rows.receipts;
        case PaymentReceived.bindKnex(db):
          return rows.payments;
        default:
          throw new Error('Unexpected posting query.');
      }
    },
  );

  const service = new ChannelPostingService(
    invoices as never,
    payments as never,
    tenancy as never,
    features as never,
    /**
     * Supplies the fixture connection for the preview duplicate check.
     */
    jest.fn().mockReturnValue(SaleInvoice.bindKnex(db)),
    jest.fn().mockReturnValue(SaleReceipt.bindKnex(db)),
    jest.fn().mockReturnValue(PaymentReceived.bindKnex(db)),
    jest.fn().mockReturnValue(Warehouse.bindKnex(db)),
    jest.fn().mockReturnValue(Customer.bindKnex(db)),
    jest.fn().mockReturnValue(Account.bindKnex(db)),
    jest.fn().mockReturnValue(TaxRateModel.bindKnex(db)),
    jest.fn().mockReturnValue(AccountTransaction.bindKnex(db)),
  );
  return {
    service,
    invoices,
    payments,
    features,
    rows,
    issued,
    paid,
    trx,
    queries,
  };
}

afterEach(
  /**
   * Prevents the test query builder from leaking into later tests.
   */
  () => {
    jest.restoreAllMocks();
  },
);
/**
 * Verifies that both native commands use the same identity and suppress buyer messages.
 */
async function postApprovedSale() {
  const { service, invoices, payments, trx, queries } = setup();
  await expect(service.post(sale, trx)).resolves.toEqual({
    invoiceId: 12,
    paymentId: 13,
  });
  expect(queries).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        sql: expect.stringMatching(/CONTACT_SERVICE.*for update/i),
        bindings: expect.arrayContaining(['customer', sale.customerId]),
      }),
      expect.objectContaining({
        sql: expect.stringMatching(
          /TAX_RATES.*IS_COMPOUND.*DELETED_AT.*for update/i,
        ),
      }),
      expect.objectContaining({
        sql: expect.stringMatching(/CURRENCY_CODE.*ACCOUNTS.*for update/i),
      }),
    ]),
  );
  expect(invoices.createSaleInvoice).toHaveBeenCalledWith(
    expect.objectContaining({
      customerId: 42,
      branchId: 2,
      delivered: true,
      referenceNo: sale.reference,
      discount: 0,
      entries: [
        expect.objectContaining({
          quantity: 2,
          rate: 45,
          discount: 0,
          sellAccountId: 102,
          taxRateId: 3,
        }),
        expect.objectContaining({
          quantity: 1,
          rate: 10,
          discount: 0,
          sellAccountId: 103,
          taxRateId: 3,
        }),
      ],
    }),
    trx,
    { suppressCustomerNotifications: true },
  );
  expect(payments.createPaymentReceived).toHaveBeenCalledWith(
    expect.objectContaining({
      customerId: 42,
      branchId: 2,
      depositAccountId: 101,
      paymentDate: sale.date,
      amount: 110,
      referenceNo: sale.transactionId,
      entries: [{ invoiceId: 12, paymentAmount: 110 }],
    }),
    trx,
    { suppressCustomerNotifications: true },
  );
}

/** Checks the current tenant for duplicates before an approval transaction exists. */
async function previewDuplicateReferences() {
  const { service, rows } = setup(db);
  rows.payments.push({ referenceNo: sale.transactionId });
  expect(await service.findDuplicateReferences([sale.transactionId])).toEqual(
    new Set([sale.transactionId]),
  );
}

/**
 * A manual entry recorded between preview and approval cannot be posted again.
 */
async function rejectDuplicateReferences() {
  const { service, rows, trx, invoices } = setup();
  rows.payments.push({ referenceNo: sale.transactionId });
  await expect(service.post(sale, trx)).rejects.toThrow(ConflictException);
  expect(invoices.createSaleInvoice).not.toHaveBeenCalled();
}

/** Keep the store's price and income account when a merchandise line has a linked item. */
it('passes the tracked item to the invoice without assigning it to shipping', async () => {
  const { service, invoices, trx } = setup();
  const lines = [{ ...sale.lines[0], itemId: 75 }, sale.lines[1]];
  await service.post({ ...sale, lines }, trx);
  const invoice = invoices.createSaleInvoice.mock.calls[0][0];
  expect(invoice.warehouseId).toBe(9);
  const [product, shipping] = invoice.entries;
  expect(product).toMatchObject({ itemId: 75, rate: 45, sellAccountId: 102 });
  expect(shipping.itemId).toBeUndefined();
});

/**
 * Rejects an invoice where opposing rounding changes would leave the gross amount unchanged.
 */
async function detectOffsettingRounding() {
  const { service, issued, payments, trx } = setup();
  issued.balance = 100.001;
  issued.taxAmountWithheld = 9.999;
  await expect(service.post(sale, trx)).rejects.toThrow(
    /issued invoice differs/,
  );
  expect(payments.createPaymentReceived).not.toHaveBeenCalled();
}
it(
  'checks persisted net and tax independently before collecting payment',
  detectOffsettingRounding,
);

/**
 * Allows cash drawer deposits only for cash on delivery after locking the account.
 */
async function checkCashAccount() {
  const { service, rows, trx, invoices, payments } = setup();
  rows.accounts[0].accountType = 'cash';
  await expect(service.post(sale, trx)).rejects.toThrow(/account type/);
  expect(invoices.createSaleInvoice).not.toHaveBeenCalled();
  const cash: ChannelSale = {
    ...sale,
    paymentKind: 'cashOnDelivery',
    transactionId: 'Store 1 #123 CASH',
  };
  await service.post(cash, trx);
  expect(payments.createPaymentReceived).toHaveBeenCalledWith(
    expect.objectContaining({
      depositAccountId: 101,
      referenceNo: cash.transactionId,
    }),
    trx,
    { suppressCustomerNotifications: true },
  );
}
it('keeps cash accounts exclusive to cash on delivery', checkCashAccount);

/**
 * Changing a mapping or payment amount must stop the native invoice command.
 */
async function revalidateMappings() {
  const { service, rows, trx, invoices, features } = setup();
  await expect(service.post({ ...sale, total: 109.99 }, trx)).rejects.toThrow(
    /approved total/,
  );
  rows.taxRates[0].rate = 5;
  await expect(service.post(sale, trx)).rejects.toThrow(/tax mapping/);
  features.accessible.mockResolvedValue(false);
  await expect(service.post(sale, trx)).rejects.toThrow(/disabled/);
  rows.accounts[0].accountType = 'income';
  await expect(service.post(sale, trx)).rejects.toThrow(/account type/);
  expect(invoices.createSaleInvoice).not.toHaveBeenCalled();
}

/**
 * The caller can roll back its claim along with the failed invoice and payment.
 */
async function detectIncompletePostings() {
  const { service, invoices, payments, rows, paid, trx } = setup();
  invoices.createSaleInvoice.mockRejectedValueOnce(new Error('Period locked'));
  await expect(service.post(sale, trx)).rejects.toThrow('Period locked');
  expect(payments.createPaymentReceived).not.toHaveBeenCalled();

  rows.transactions[2].credit = 109.99;
  await expect(service.post(sale, trx)).rejects.toThrow(/ledgers/);
  rows.transactions.pop();
  await expect(service.post(sale, trx)).rejects.toThrow(/ledgers/);
  paid.taxes.length = 0;
  await expect(service.post(sale, trx)).rejects.toThrow(/missing tax/);
}

/**
 * Checks rate precision, integer quantities and missing tax mappings.
 */
function checkMonetaryPrecision() {
  const line = sale.lines[0];
  expect(canPostChannelLine(line, 2, 10)).toBe(true);
  expect(canPostChannelLine(line, 2)).toBe(false);
  expect(canPostChannelLine({ ...line, taxRateId: undefined }, 2, 10)).toBe(
    false,
  );
  expect(canPostChannelLine({ ...line, tax: 9.01 }, 2, 10)).toBe(false);
  expect(canPostChannelLine({ ...line, quantity: 0.25 }, 2, 10)).toBe(false);
  expect(canPostChannelLine({ ...line, quantity: 0 }, 2, 10)).toBe(false);
  expect(
    canPostChannelLine(
      {
        ...line,
        quantity: 1e6,
        amount: 0.01,
        tax: 0,
        taxRateId: undefined,
      },
      2,
    ),
  ).toBe(false);
  const dinars = { ...line, amount: 90.01, tax: 9.001 };
  expect(canPostChannelLine(dinars, 3, 10)).toBe(true);
  expect(canPostChannelLine(dinars, 2, 10)).toBe(false);
  expect(canPostChannelLine({ ...dinars, tax: 9 }, 3, 10)).toBe(false);
  expect(canPostChannelLine(line, 0, 10)).toBe(true);
  expect(canPostChannelLine({ ...line, amount: 90.001 }, 0, 10)).toBe(false);
}

/**
 * Regular invoice and payment creation must continue sending their configured messages.
 */
async function suppressBuyerNotifications() {
  const notifications = { notifyDetailsBySmsAfterCreation: jest.fn() };
  const invoices = new SaleInvoiceSmsNotificationSubscriber(
    notifications as never,
  );
  const payments = new PaymentReceivedSmsNotificationSubscriber(
    notifications as never,
  );
  for (const suppressCustomerNotifications of [true, false]) {
    await invoices['handleNotifyBySmsAfterCreation']({
      saleInvoiceId: 12,
      suppressCustomerNotifications,
    } as never);
    await payments['handleNotifyBySmsAfterCreation']({
      paymentReceiveId: 13,
      suppressCustomerNotifications,
    } as never);
    await new Promise(setImmediate);
    expect(notifications.notifyDetailsBySmsAfterCreation).toHaveBeenCalledTimes(
      suppressCustomerNotifications ? 0 : 2,
    );
  }
}

it(
  'posts the approved net lines and one linked payment in the supplied transaction',
  postApprovedSale,
);
it(
  'finds an existing payment reference on the tenant connection during preview',
  previewDuplicateReferences,
);
it(
  'rechecks payment references in the approval transaction',
  rejectDuplicateReferences,
);
it(
  'revalidates the locked rates, accounts and approved total',
  revalidateMappings,
);
it(
  'propagates native period locks and refuses incomplete accounting records',
  detectIncompletePostings,
);
it(
  'keeps preview and posting aligned at native monetary precision',
  checkMonetaryPrecision,
);
it('suppresses only imported buyer messages', suppressBuyerNotifications);
