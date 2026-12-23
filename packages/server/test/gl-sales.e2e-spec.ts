import request = require('supertest');
import { faker } from '@faker-js/faker';
import * as moment from 'moment';
import { Account } from '@/modules/Accounts/models/Account.model';
import { AccountTransaction } from '@/modules/Accounts/models/AccountTransaction.model';
import { Customer } from '@/modules/Customers/models/Customer';
import { LedgerEntriesStorageService } from '@/modules/Ledger/LedgerEntriesStorage.service';
import { SaleInvoiceIncrement } from '@/modules/SaleInvoices/commands/SaleInvoiceIncrement.service';
import { SaleInvoice } from '@/modules/SaleInvoices/models/SaleInvoice';
import { Setting } from '@/modules/Settings/models/Setting';
import { app } from './init-app-test';
import { getTenantDb } from './_utils/reconciliation';
import {
  authHeaders,
  cancelTransactionsLock,
  createCustomer,
  createServiceItem,
  createTaxRate,
  expectBalanced,
  expectLegs,
  fetchLegs,
  getBaseCurrency,
} from './_utils/gl';

describe('GL entries — Sales transactions (e2e)', () => {
  let baseCurrency: string;
  let customerId: number;
  let foreignCustomerId: number;
  let itemId: number;
  let taxRate10: number;

  beforeAll(async () => {
    await cancelTransactionsLock();

    baseCurrency = await getBaseCurrency();
    customerId = await createCustomer(baseCurrency);
    foreignCustomerId = await createCustomer('EUR');
    itemId = await createServiceItem();
    taxRate10 = await createTaxRate(10);
  });

  describe('Sale Invoice', () => {
    /** Submits a delivered invoice with optional overrides. */
    const postInvoice = (overrides: Record<string, unknown> = {}) =>
      request(app.getHttpServer())
        .post('/sale-invoices')
        .set(authHeaders())
        .send({
          customerId,
          invoiceDate: '2023-01-01',
          dueDate: '2023-02-01',
          invoiceNo: faker.string.uuid(),
          referenceNo: 'REF-000201',
          delivered: true,
          discountType: 'percentage',
          discount: 10,
          branchId: 1,
          warehouseId: 1,
          entries: [
            {
              index: 1,
              itemId,
              quantity: 1,
              rate: 1000,
              description: 'Item description...',
            },
          ],
          ...overrides,
        });

    /** Returns the ID of a successfully created invoice. */
    const createInvoice = async (overrides: Record<string, unknown> = {}) => {
      const res = await postInvoice(overrides).expect(201);
      return res.body.id;
    };

    it.each(['number increment', 'journal posting'])(
      'rolls back the invoice and balances when %s fails',
      /** A rejected subscriber must abort the enclosing database transaction. */
      async (operation) => {
        const db = await getTenantDb();
        const invoiceNo = faker.string.uuid();
        /** Captures the counter and balances affected by posting the invoice. */
        const postingState = () =>
          Promise.all([
            Setting.query(db).findOne({
              group: 'sales_invoices',
              key: 'next_number',
            }),
            Customer.query(db).findById(customerId).select('balance'),
            Account.query(db)
              .whereIn('code', ['10007', '50002', '40008'])
              .select('id', 'amount')
              .orderBy('id'),
          ]);
        const before = await postingState();
        const failure = new Error('ER_LOCK_DEADLOCK');
        const spy =
          operation === 'number increment'
            ? jest
                .spyOn(
                  SaleInvoiceIncrement.prototype,
                  'incrementNextInvoiceNumber',
                )
                .mockRejectedValueOnce(failure)
            : jest
                .spyOn(app.get(LedgerEntriesStorageService), 'saveEntries')
                .mockRejectedValueOnce(failure);
        try {
          await postInvoice({ invoiceNo }).expect(500);
          expect(spy).toHaveBeenCalled();
          expect(
            await SaleInvoice.query(db).findOne({ invoiceNo }),
          ).toBeUndefined();
          expect(
            await AccountTransaction.query(db).where(
              'transactionNumber',
              invoiceNo,
            ),
          ).toHaveLength(0);
          expect(await postingState()).toEqual(before);
        } finally {
          spy.mockRestore();
        }
      },
    );

    /** The next invoice number is allocated inside the transaction that writes it. */
    it('assigns distinct numbers to concurrent automatically numbered invoices', async () => {
      const otherCustomerId = await createCustomer(baseCurrency);
      const ids = await Promise.all([
        createInvoice({ invoiceNo: undefined }),
        createInvoice({
          invoiceNo: undefined,
          customerId: otherCustomerId,
          entries: [
            { index: 1, itemId, quantity: 1, rate: 100, sellAccountId: 1025 },
          ],
        }),
      ]);
      const invoices = await SaleInvoice.query(await getTenantDb()).findByIds(
        ids,
      );
      expect(invoices).toHaveLength(2);
      expect(invoices[0].invoiceNo).not.toBe(invoices[1].invoiceNo);
    });

    /** Switches the invoice counter on or off for the concurrent requests. */
    const setAutoIncrement = (value: boolean) =>
      request(app.getHttpServer())
        .put('/settings')
        .set(authHeaders())
        .send({
          options: [{ group: 'sales_invoices', key: 'auto_increment', value }],
        })
        .expect(200);

    it.each([
      { shared: 'customer', autoIncrement: true },
      { shared: 'customer', autoIncrement: false },
      { shared: 'income account', autoIncrement: true },
      { shared: 'income account', autoIncrement: false },
      { shared: 'receivable account only', autoIncrement: false },
    ])(
      'persists both concurrent delivered invoices with shared $shared and auto-increment=$autoIncrement',
      /** Checks each returned invoice and its journal after both requests finish. */
      async ({ shared, autoIncrement }) => {
        const settings = await request(app.getHttpServer())
          .get('/settings')
          .set(authHeaders())
          .expect(200);
        const original = settings.body.find(
          /** Selects the invoice counter preference to restore after the test. */
          ({ group, key }) =>
            group === 'sales_invoices' && key === 'auto_increment',
        ).value;
        const sameIncomeAccount = shared === 'income account';
        const entry = { index: 1, itemId, quantity: 1, rate: 100 };
        const invoices = [
          {
            customerId,
            invoiceNo: faker.string.uuid(),
            discount: 0,
            entries: [entry],
          },
          {
            customerId:
              shared === 'customer'
                ? customerId
                : await createCustomer(baseCurrency),
            invoiceNo: faker.string.uuid(),
            discount: 0,
            entries: [
              sameIncomeAccount ? entry : { ...entry, sellAccountId: 1025 },
            ],
          },
        ];

        try {
          if (original !== autoIncrement) await setAutoIncrement(autoIncrement);
          const ids = await Promise.all(invoices.map(createInvoice));
          expect(ids[0]).not.toBe(ids[1]);

          for (const [index, id] of ids.entries()) {
            const { invoiceNo, customerId: contactId } = invoices[index];
            const invoice = await request(app.getHttpServer())
              .get(`/sale-invoices/${id}`)
              .set(authHeaders())
              .expect(200);
            expect(invoice.body.invoice_no).toBe(invoiceNo);
            expect(invoice.body.entries).toHaveLength(1);

            const legs = await fetchLegs('SaleInvoice', id);
            expectBalanced(legs);
            expectLegs(legs, [
              { accountCode: '10007', contactId, debit: 100 },
              {
                accountCode:
                  !sameIncomeAccount && index === 1 ? '50001' : '50002',
                credit: 100,
              },
            ]);
          }
        } finally {
          if (original !== autoIncrement) await setAutoIncrement(original);
        }
      },
    );

    it('posts a balanced journal for a plain delivered invoice with discount', async () => {
      const invoiceId = await createInvoice();

      const legs = await fetchLegs('SaleInvoice', invoiceId);

      expectBalanced(legs);
      // The invoice journal entries are accrual basis flagged.
      expect(legs.every((leg) => leg.basis === 'accrual')).toBe(true);
      expectLegs(
        legs,
        [
          { accountCode: '10007', contactId: customerId, debit: 900 },
          { accountCode: '50002', credit: 1000 },
          { accountCode: '40008', debit: 100 },
        ],
        'SaleInvoice',
      );
    });

    it('posts a balanced journal for a tax-exclusive invoice', async () => {
      const invoiceId = await createInvoice({
        entries: [
          {
            index: 1,
            itemId,
            quantity: 1,
            rate: 1000,
            taxRateId: taxRate10,
            description: 'Item description...',
          },
        ],
      });

      const legs = await fetchLegs('SaleInvoice', invoiceId);

      expectBalanced(legs);
      expectLegs(
        legs,
        [
          { accountCode: '10007', contactId: customerId, debit: 1000 },
          { accountCode: '50002', credit: 1000 },
          { accountCode: '20006', credit: 100 },
          { accountCode: '40008', debit: 100 },
        ],
        'SaleInvoice',
      );
    });

    it('posts a balanced journal for a tax-inclusive invoice', async () => {
      const invoiceId = await createInvoice({
        isInclusiveTax: true,
        entries: [
          {
            index: 1,
            itemId,
            quantity: 1,
            rate: 1000,
            taxRateId: taxRate10,
            description: 'Item description...',
          },
        ],
      });

      const legs = await fetchLegs('SaleInvoice', invoiceId);

      expectBalanced(legs);
      expectLegs(
        legs,
        [
          { accountCode: '10007', contactId: customerId, debit: 900 },
          { accountCode: '50002', credit: 909.09 },
          { accountCode: '20006', credit: 90.91 },
          { accountCode: '40008', debit: 100 },
        ],
        'SaleInvoice',
      );
    });

    it('posts a balanced journal for an invoice with adjustment', async () => {
      const invoiceId = await createInvoice({
        adjustment: 50,
      });

      const legs = await fetchLegs('SaleInvoice', invoiceId);

      expectBalanced(legs);
      expectLegs(
        legs,
        [
          { accountCode: '10007', contactId: customerId, debit: 950 },
          { accountCode: '50002', credit: 1000 },
          { accountCode: '40008', debit: 100 },
          { accountCode: '40010', credit: 50 },
        ],
        'SaleInvoice',
      );
    });

    it('posts a balanced journal for a multi-currency tax-exclusive invoice', async () => {
      const invoiceId = await createInvoice({
        customerId: foreignCustomerId,
        exchangeRate: 1.2,
        entries: [
          {
            index: 1,
            itemId,
            quantity: 1,
            rate: 1000,
            taxRateId: taxRate10,
            description: 'Item description...',
          },
        ],
      });

      const legs = await fetchLegs('SaleInvoice', invoiceId);

      expectBalanced(legs);
      expectLegs(
        legs,
        [
          { contactId: foreignCustomerId, debit: 1200 },
          { accountCode: '50002', credit: 1200 },
          { accountCode: '20006', credit: 120 },
          { accountCode: '40008', debit: 120 },
        ],
        'SaleInvoice',
      );
    });
  });

  describe('Sale Receipt', () => {
    it('posts a balanced journal for a closed sale receipt with discount', async () => {
      const res = await request(app.getHttpServer())
        .post('/sale-receipts')
        .set(authHeaders())
        .send({
          customerId,
          depositAccountId: 1000,
          receiptDate: '2022-02-02',
          receiptNumber: faker.string.uuid(),
          referenceNo: '123',
          closed: true,
          discount: 100,
          discountType: 'amount',
          branchId: 1,
          warehouseId: 1,
          entries: [
            {
              index: 1,
              itemId,
              quantity: 1,
              rate: 2000,
              description: 'asdfsadf',
            },
          ],
        })
        .expect(201);

      const legs = await fetchLegs('SaleReceipt', res.body.id);

      expectBalanced(legs);
      expectLegs(
        legs,
        [
          { accountCode: '10001', debit: 1900 },
          { accountCode: '50002', credit: 2000 },
          { accountCode: '40008', debit: 100 },
        ],
        'SaleReceipt',
      );
    });

    it('posts a balanced journal for a closed sale receipt with an amount-type line discount', async () => {
      const res = await request(app.getHttpServer())
        .post('/sale-receipts')
        .set(authHeaders())
        .send({
          customerId,
          depositAccountId: 1000,
          receiptDate: '2022-02-02',
          receiptNumber: faker.string.uuid(),
          referenceNo: '123',
          closed: true,
          branchId: 1,
          warehouseId: 1,
          entries: [
            {
              index: 1,
              itemId,
              quantity: 2,
              rate: 1000,
              discount: 100,
              discountType: 'amount',
              description: 'Item description...',
            },
          ],
        })
        .expect(201);

      const legs = await fetchLegs('SaleReceipt', res.body.id);

      expectBalanced(legs);
      expectLegs(
        legs,
        [
          { accountCode: '10001', debit: 1900 },
          { accountCode: '50002', credit: 1900 },
        ],
        'SaleReceipt',
      );
    });
  });

  describe('Payment Received', () => {
    it('posts a balanced journal for a payment received against an invoice', async () => {
      const invoiceRes = await request(app.getHttpServer())
        .post('/sale-invoices')
        .set(authHeaders())
        .send({
          customerId,
          invoiceDate: '2023-01-01',
          dueDate: '2023-02-01',
          invoiceNo: faker.string.uuid(),
          referenceNo: 'REF-000201',
          delivered: true,
          branchId: 1,
          warehouseId: 1,
          entries: [
            {
              index: 1,
              itemId,
              quantity: 1,
              rate: 1000,
              description: 'Item description...',
            },
          ],
        })
        .expect(201);

      const paymentRes = await request(app.getHttpServer())
        .post('/payments-received')
        .set(authHeaders())
        .send({
          customerId,
          paymentDate: '2023-01-01',
          exchangeRate: 1,
          referenceNo: faker.string.uuid(),
          depositAccountId: 1000,
          paymentReceiveNo: faker.string.uuid(),
          statement: 'Payment received for invoice',
          entries: [
            { index: 1, invoiceId: invoiceRes.body.id, paymentAmount: 1000 },
          ],
          branchId: 1,
        })
        .expect(201);

      const accrualLegs = await fetchLegs(
        'PaymentReceive',
        paymentRes.body.id,
        'accrual',
      );
      const cashLegs = await fetchLegs(
        'PaymentReceive',
        paymentRes.body.id,
        'cash',
      );

      expectBalanced(accrualLegs);
      expectLegs(
        accrualLegs,
        [
          // Accrual basis: Dr deposit / Cr A/R.
          { accountCode: '10001', debit: 1000, basis: 'accrual' },
          {
            accountCode: '10007',
            contactId: customerId,
            credit: 1000,
            basis: 'accrual',
          },
        ],
        'PaymentReceive (accrual)',
      );

      expectBalanced(cashLegs);
      expectLegs(
        cashLegs,
        [
          // Cash basis: Dr deposit / Cr income.
          { accountCode: '10001', debit: 1000, basis: 'cash' },
          { accountCode: '50002', credit: 1000, basis: 'cash' },
        ],
        'PaymentReceive (cash)',
      );
    });

    it('posts both accrual and cash journals for a partial payment of a taxed invoice', async () => {
      const invoiceRes = await request(app.getHttpServer())
        .post('/sale-invoices')
        .set(authHeaders())
        .send({
          customerId,
          invoiceDate: '2023-01-01',
          dueDate: '2023-02-01',
          invoiceNo: faker.string.uuid(),
          referenceNo: 'REF-000202',
          delivered: true,
          branchId: 1,
          warehouseId: 1,
          entries: [
            {
              index: 1,
              itemId,
              quantity: 1,
              rate: 1000,
              taxRateId: taxRate10,
              description: 'Item description...',
            },
          ],
        })
        .expect(201);

      const paymentRes = await request(app.getHttpServer())
        .post('/payments-received')
        .set(authHeaders())
        .send({
          customerId,
          paymentDate: '2023-01-01',
          exchangeRate: 1,
          referenceNo: faker.string.uuid(),
          depositAccountId: 1000,
          paymentReceiveNo: faker.string.uuid(),
          statement: 'Partial payment received for invoice',
          entries: [
            { index: 1, invoiceId: invoiceRes.body.id, paymentAmount: 550 },
          ],
          branchId: 1,
        })
        .expect(201);

      const accrualLegs = await fetchLegs(
        'PaymentReceive',
        paymentRes.body.id,
        'accrual',
      );
      const cashLegs = await fetchLegs(
        'PaymentReceive',
        paymentRes.body.id,
        'cash',
      );

      expectBalanced(accrualLegs);
      expectLegs(
        accrualLegs,
        [
          // Accrual basis: Dr deposit / Cr A/R.
          { accountCode: '10001', debit: 550, basis: 'accrual' },
          {
            accountCode: '10007',
            contactId: customerId,
            credit: 550,
            basis: 'accrual',
          },
        ],
        'PaymentReceive (accrual)',
      );

      expectBalanced(cashLegs);
      expectLegs(
        cashLegs,
        [
          // Cash basis: the paid proportion of the invoice composition.
          { accountCode: '10001', debit: 550, basis: 'cash' },
          { accountCode: '50002', credit: 500, basis: 'cash' },
          { accountCode: '20006', credit: 50, basis: 'cash' },
        ],
        'PaymentReceive (cash)',
      );
    });
  });

  describe('Credit Note', () => {
    it('posts a balanced journal for an opened credit note with discount', async () => {
      const res = await request(app.getHttpServer())
        .post('/credit-notes')
        .set(authHeaders())
        .send({
          customerId,
          creditNoteDate: '2020-02-02',
          open: true,
          branchId: 1,
          warehouseId: 1,
          entries: [
            {
              index: 1,
              itemId,
              quantity: 1,
              rate: 1000,
              description: "It's description here.",
            },
          ],
          discount: '100',
          discountType: 'amount',
        })
        .expect(201);

      const legs = await fetchLegs('CreditNote', res.body.id);

      expectBalanced(legs);
      expectLegs(
        legs,
        [
          {
            accountCode: '10007',
            contactId: customerId,
            credit: 900,
            basis: 'accrual',
          },
          { accountCode: '50002', debit: 1000, basis: 'accrual' },
          { accountCode: '40008', credit: 100, basis: 'accrual' },
        ],
        'CreditNote',
      );
    });

    it('posts a balanced journal for an opened credit note with an amount-type line discount', async () => {
      const res = await request(app.getHttpServer())
        .post('/credit-notes')
        .set(authHeaders())
        .send({
          customerId,
          creditNoteDate: '2020-02-02',
          open: true,
          branchId: 1,
          warehouseId: 1,
          entries: [
            {
              index: 1,
              itemId,
              quantity: 2,
              rate: 1000,
              discount: 100,
              discountType: 'amount',
              description: "It's description here.",
            },
          ],
        })
        .expect(201);

      const legs = await fetchLegs('CreditNote', res.body.id);

      expectBalanced(legs);
      expectLegs(
        legs,
        [
          {
            accountCode: '10007',
            contactId: customerId,
            credit: 1900,
            basis: 'accrual',
          },
          { accountCode: '50002', debit: 1900, basis: 'accrual' },
        ],
        'CreditNote',
      );
    });

    it('posts both accrual and cash journals for a credit note refund', async () => {
      const creditNoteRes = await request(app.getHttpServer())
        .post('/credit-notes')
        .set(authHeaders())
        .send({
          customerId,
          creditNoteDate: '2020-02-02',
          open: true,
          branchId: 1,
          warehouseId: 1,
          entries: [
            {
              index: 1,
              itemId,
              quantity: 1,
              rate: 1000,
              description: "It's description here.",
            },
          ],
        })
        .expect(201);

      const refundRes = await request(app.getHttpServer())
        .post(`/credit-notes/${creditNoteRes.body.id}/refunds`)
        .set(authHeaders())
        .send({
          fromAccountId: 1000,
          amount: 1000,
          exchangeRate: 1,
          referenceNo: faker.string.uuid(),
          description: 'Refund credit note',
          date: '2020-02-03',
        })
        .expect(201);

      const accrualLegs = await fetchLegs(
        'RefundCreditNote',
        refundRes.body.id,
        'accrual',
      );
      const cashLegs = await fetchLegs(
        'RefundCreditNote',
        refundRes.body.id,
        'cash',
      );

      expectBalanced(accrualLegs);
      expectLegs(
        accrualLegs,
        [
          // Accrual basis: Dr A/R / Cr withdrawal account.
          {
            accountCode: '10007',
            contactId: customerId,
            debit: 1000,
            basis: 'accrual',
          },
          { accountCode: '10001', credit: 1000, basis: 'accrual' },
        ],
        'RefundCreditNote (accrual)',
      );

      expectBalanced(cashLegs);
      expectLegs(
        cashLegs,
        [
          // Cash basis: Dr income / Cr withdrawal account.
          { accountCode: '50002', debit: 1000, basis: 'cash' },
          { accountCode: '10001', credit: 1000, basis: 'cash' },
        ],
        'RefundCreditNote (cash)',
      );
    });
  });

  describe('Sale Invoice Write-off', () => {
    it('posts a balanced journal for an invoice write-off', async () => {
      const invoiceRes = await request(app.getHttpServer())
        .post('/sale-invoices')
        .set(authHeaders())
        .send({
          customerId,
          invoiceDate: '2023-01-01',
          dueDate: '2023-02-01',
          invoiceNo: faker.string.uuid(),
          referenceNo: 'REF-000201',
          delivered: true,
          branchId: 1,
          warehouseId: 1,
          entries: [
            {
              index: 1,
              itemId,
              quantity: 1,
              rate: 1000,
              description: 'Item description...',
            },
          ],
        })
        .expect(201);

      await request(app.getHttpServer())
        .post(`/sale-invoices/${invoiceRes.body.id}/writeoff`)
        .set(authHeaders())
        .send({
          expenseAccountId: 1024,
          date: '2023-01-15',
          reason: 'Write off reason',
        })
        .expect(200);

      const legs = await fetchLegs('InvoiceWriteOff', invoiceRes.body.id);

      expectBalanced(legs);
      // The write-off entries are dated on the write-off date, not the invoice date.
      expect(
        legs.every(
          (leg) => moment(leg.date).format('YYYY-MM-DD') === '2023-01-15',
        ),
      ).toBe(true);
      expectLegs(
        legs,
        [
          { accountCode: '40007', debit: 1000, basis: 'accrual' },
          {
            accountCode: '10007',
            contactId: customerId,
            credit: 1000,
            basis: 'accrual',
          },
        ],
        'InvoiceWriteOff',
      );

      // The write-off has no cash movement, so it must not appear in the
      // cash basis journal.
      const cashLegs = await fetchLegs(
        'InvoiceWriteOff',
        invoiceRes.body.id,
        'cash',
      );
      expect(cashLegs).toHaveLength(0);
    });
  });
});
