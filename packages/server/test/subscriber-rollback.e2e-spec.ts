import { faker } from '@faker-js/faker';
import type { Knex } from 'knex';
import request = require('supertest');
import { AccountTransaction } from '@/modules/Accounts/models/AccountTransaction.model';
import { Bill } from '@/modules/Bills/models/Bill';
import { Contact } from '@/modules/Contacts/models/Contact';
import { SaleInvoice } from '@/modules/SaleInvoices/models/SaleInvoice';
import {
  authHeaders,
  cancelTransactionsLock,
  createCustomer,
  createServiceItem,
  createVendor,
  getBaseCurrency,
} from './_utils/gl';
import { getTenantDb, post } from './_utils/reconciliation';
import { app } from './init-app-test';

/** Fails a journal insert before the subscriber's transaction can commit. */
function failJournalInsert() {
  return jest
    .spyOn(AccountTransaction.prototype, '$afterInsert')
    .mockImplementationOnce(
      /** Simulates a storage failure inside the subscriber's transaction. */
      () => {
        throw new Error('Journal insertion failed');
      },
    );
}

/** Checks committed state outside the transaction used by each request. */
describe('Journal subscriber rollback (e2e)', () => {
  let db: Knex;
  let currency: string;

  /** Uses the test organization's currency and ledger. */
  beforeAll(async () => {
    await cancelTransactionsLock();
    db = await getTenantDb();
    currency = await getBaseCurrency();
  });

  afterEach(jest.restoreAllMocks);

  /** Returns the persisted entries, including IDs so replaced rows cannot pass. */
  const entries = (referenceType: string, referenceId: number) =>
    AccountTransaction.query(db)
      .where({ referenceType, referenceId })
      .orderBy('id')
      .select('id', 'accountId', 'debit', 'credit');

  it.each(['sale-invoices', 'bills'])(
    'does not persist a published document at /%s when posting fails',
    /** Forces a failure after insertion and checks the database outside the request. */
    async (resource) => {
      const referenceNo = faker.string.alphanumeric(12);
      const itemId = await createServiceItem();
      const document =
        resource === 'sale-invoices'
          ? {
              customerId: await createCustomer(currency),
              invoiceNo: faker.string.uuid(),
              invoiceDate: '2024-01-01',
              delivered: true,
            }
          : {
              vendorId: await createVendor(currency),
              billNumber: faker.string.alphanumeric(10),
              billDate: '2024-01-01',
              open: true,
            };
      const failure = failJournalInsert();
      await post(`/${resource}`, {
        ...document,
        referenceNo,
        dueDate: '2024-02-01',
        branchId: 1,
        warehouseId: 1,
        entries: [{ index: 1, itemId, quantity: 1, rate: 100 }],
      }).expect(500);

      expect(failure).toHaveBeenCalled();
      const saved =
        resource === 'sale-invoices'
          ? await SaleInvoice.query(db).findOne({ referenceNo })
          : await Bill.query(db).findOne({ referenceNo });
      expect(saved).toBeUndefined();
    },
  );

  /** A failed rewrite must preserve both the invoice and its previous journal. */
  it('rolls back a delivered invoice edit when replacement posting fails', async () => {
    const customerId = await createCustomer(currency);
    const itemId = await createServiceItem();
    const invoice = {
      customerId,
      invoiceNo: faker.string.uuid(),
      invoiceDate: '2024-01-01',
      dueDate: '2024-02-01',
      referenceNo: 'original',
      delivered: true,
      branchId: 1,
      warehouseId: 1,
      entries: [{ index: 1, itemId, quantity: 1, rate: 100 }],
    };
    const { body } = await post('/sale-invoices', invoice).expect(201);
    const before = await entries('SaleInvoice', body.id);
    expect(before.length).toBeGreaterThan(0);

    const failure = failJournalInsert();
    await request(app.getHttpServer())
      .put(`/sale-invoices/${body.id}`)
      .set(authHeaders())
      .send({
        ...invoice,
        referenceNo: 'updated',
        entries: [{ ...invoice.entries[0], rate: 250 }],
      })
      .expect(500);

    expect(failure).toHaveBeenCalled();
    const saved = await SaleInvoice.query(db)
      .findById(body.id)
      .throwIfNotFound();
    expect(saved.referenceNo).toBe(invoice.referenceNo);
    expect(await entries('SaleInvoice', body.id)).toEqual(before);
  });

  it.each([
    ['customers', createCustomer, 'CustomerOpeningBalance'],
    ['vendors', createVendor, 'VendorOpeningBalance'],
  ] as const)(
    'keeps the original opening balance and journal for %s until deletion',
    /** Exercises the contact update, failed rewrite and successful reversal before deletion. */
    async (resource, createContact, referenceType) => {
      const id = await createContact(currency);
      const path = `/${resource}/${id}`;
      /** Changes the balance through the same endpoint used by the contact editor. */
      const changeBalance = (openingBalance: number) =>
        request(app.getHttpServer())
          .put(`${path}/opening-balance`)
          .set(authHeaders())
          .send({
            openingBalance,
            openingBalanceAt: '2024-01-01',
            openingBalanceExchangeRate: 1,
          });

      await changeBalance(100).expect(200);
      const before = await entries(referenceType, id);
      expect(before.length).toBeGreaterThan(0);
      const failure = failJournalInsert();
      await changeBalance(250).expect(500);
      expect(failure).toHaveBeenCalled();
      const saved = await Contact.query(db).findById(id).throwIfNotFound();
      expect(Number(saved.openingBalance)).toBe(100);
      expect(await entries(referenceType, id)).toEqual(before);

      await request(app.getHttpServer())
        .delete(path)
        .set(authHeaders())
        .expect(200);
      expect(await entries(referenceType, id)).toHaveLength(0);
    },
  );
});
