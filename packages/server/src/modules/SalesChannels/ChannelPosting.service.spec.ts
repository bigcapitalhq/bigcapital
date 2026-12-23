import type { Knex } from 'knex';
import { ConflictException } from '@nestjs/common';
import { Model } from 'objection';
import { SaleInvoiceSmsNotificationSubscriber } from '../SaleInvoices/subscribers/SaleInvoiceSmsNotificationSubscriber';
import { PaymentReceivedSmsNotificationSubscriber } from '../PaymentReceived/subscribers/PaymentReceivedSmsNotificationSubscriber';
import {
  canPostChannelLine,
  ChannelPostingService,
  ChannelSale,
} from './ChannelPosting.service';

const sale: ChannelSale = {
  customerId: 42,
  branchId: 2,
  clearingAccountId: 101,
  method: 'woocommerce_payments',
  currency: 'USD',
  date: '2026-07-15',
  reference: 'WooCommerce:1:123',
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

/** Builds an isolated tenant transaction with the expected result of each native subscriber. */
function setup() {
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
    withGraphFetched: jest.fn().mockResolvedValue(paid),
  };
  const rows = {
    sales_invoices: [],
    sales_receipts: [],
    payment_receives: [] as { referenceNo: string }[],
    contacts: [{ id: 42 }],
    accounts: [
      { id: 101, accountType: 'bank', currencyCode: 'USD' },
      { id: 102, accountType: 'income', currencyCode: 'USD' },
      { id: 103, accountType: 'other-income', currencyCode: 'USD' },
    ],
    tax_rates: [{ id: 3, rate: 10 }],
    accounts_transactions: [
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

  /** Imitates the tenant queries used for mappings and the post-write integrity checks. */
  function query(table: keyof typeof rows) {
    const builder = {
      findById: jest.fn().mockReturnValue(issued),
      where: jest.fn().mockReturnThis(),
      orWhere: jest.fn().mockReturnThis(),
      distinct: jest.fn().mockReturnThis(),
      whereNull: jest.fn().mockReturnThis(),
      whereIn: jest.fn().mockReturnThis(),
      forUpdate: jest.fn().mockReturnThis(),
      first: jest.fn().mockResolvedValue(rows[table][0]),
      select: jest.fn().mockReturnThis(),
      groupBy: jest.fn().mockResolvedValue(rows[table]),
      sum: jest.fn().mockReturnThis(),
    };
    if (table === 'accounts' || table === 'tax_rates') {
      builder.select.mockResolvedValue(rows[table]);
    } else if (table !== 'accounts_transactions') {
      builder.whereIn.mockResolvedValue(rows[table]);
    }
    return builder;
  }

  const trx = {} as Knex.Transaction;
  jest.spyOn(Model, 'query').mockImplementation(
    /** Require every native model to read from the transaction holding the claim. */
    function (this: typeof Model, connection) {
      expect(connection).toBe(trx);
      return query(this.tableName as keyof typeof rows) as never;
    },
  );

  const service = new ChannelPostingService(
    invoices as never,
    payments as never,
    tenancy as never,
    features as never,
    /** Supplies the fixture connection for the preview duplicate check. */
    () => trx,
  );
  return { service, invoices, payments, features, rows, issued, paid, trx };
}

afterEach(
  /** Prevents the test query builder from leaking into later tests. */
  () => {
    jest.restoreAllMocks();
  },
);
/** Verifies that both native commands use the same identity and suppress buyer messages. */
async function postApprovedSale() {
  const { service, invoices, payments, trx } = setup();
  await expect(service.post(sale, trx)).resolves.toEqual({
    invoiceId: 12,
    paymentId: 13,
  });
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

/** A manual entry recorded between preview and approval cannot be posted again. */
async function rejectDuplicateReferences() {
  const { service, rows, trx, invoices } = setup();
  rows.payment_receives.push({ referenceNo: sale.transactionId });
  expect(await service.findDuplicateReferences([sale.transactionId])).toEqual(
    new Set([sale.transactionId]),
  );
  await expect(service.post(sale, trx)).rejects.toThrow(ConflictException);
  expect(invoices.createSaleInvoice).not.toHaveBeenCalled();
}

/** Rejects an invoice where opposing rounding changes would leave the gross amount unchanged. */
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

/** Allows cash drawer deposits only for cash on delivery after locking the account. */
async function checkCashAccount() {
  const { service, rows, trx, invoices, payments } = setup();
  rows.accounts[0].accountType = 'cash';
  await expect(service.post(sale, trx)).rejects.toThrow(/account type/);
  expect(invoices.createSaleInvoice).not.toHaveBeenCalled();
  const cash = {
    ...sale,
    method: 'cod',
    transactionId: 'WooCommerce 1 #123 COD',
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

/** Changing a mapping or payment amount must stop the native invoice command. */
async function revalidateMappings() {
  const { service, rows, trx, invoices, features } = setup();
  await expect(service.post({ ...sale, total: 109.99 }, trx)).rejects.toThrow(
    /approved total/,
  );
  rows.tax_rates[0].rate = 5;
  await expect(service.post(sale, trx)).rejects.toThrow(/tax mapping/);
  features.accessible.mockResolvedValue(false);
  await expect(service.post(sale, trx)).rejects.toThrow(/disabled/);
  rows.accounts[0].accountType = 'income';
  await expect(service.post(sale, trx)).rejects.toThrow(/account type/);
  expect(invoices.createSaleInvoice).not.toHaveBeenCalled();
}

/** The caller can roll back its claim along with the failed invoice and payment. */
async function detectIncompletePostings() {
  const { service, invoices, payments, rows, paid, trx } = setup();
  invoices.createSaleInvoice.mockRejectedValueOnce(new Error('Period locked'));
  await expect(service.post(sale, trx)).rejects.toThrow('Period locked');
  expect(payments.createPaymentReceived).not.toHaveBeenCalled();

  rows.accounts_transactions[2].credit = 109.99;
  await expect(service.post(sale, trx)).rejects.toThrow(/ledgers/);
  rows.accounts_transactions.pop();
  await expect(service.post(sale, trx)).rejects.toThrow(/ledgers/);
  paid.taxes.length = 0;
  await expect(service.post(sale, trx)).rejects.toThrow(/missing tax/);
}

/** Checks rate precision, integer quantities and missing tax mappings. */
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

/** Regular invoice and payment creation must continue sending their configured messages. */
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
  'rejects an existing payment reference at preview and approval time',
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
