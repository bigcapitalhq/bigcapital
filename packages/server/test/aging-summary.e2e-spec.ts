import request = require('supertest');
import { faker } from '@faker-js/faker';
import { app } from './init-app-test';
import {
  authHeaders,
  cancelTransactionsLock,
  createCustomer,
  createServiceItem,
  createVendor,
  getBaseCurrency,
} from './_utils/gl';
import { post } from './_utils/reconciliation';

describe('Aging Summary (e2e)', () => {
  let contactFilter: Record<string, object>;

  /** Requests one aging report for the contact created by this spec. */
  const getReport = (side: string, query: object) =>
    request(app.getHttpServer())
      .get(`/reports/${side}-aging-summary`)
      .set(authHeaders())
      .query({ ...contactFilter[side], ...query });

  beforeAll(async () => {
    await cancelTransactionsLock();
    const currencyCode = await getBaseCurrency();
    const customerId = await createCustomer(currencyCode);
    const vendorId = await createVendor(currencyCode);
    const itemId = await createServiceItem();
    const document = {
      dueDate: '2026-01-31',
      branchId: 1,
      warehouseId: 1,
      entries: [{ index: 1, itemId, quantity: 1, rate: 100 }],
    };
    await post('/sale-invoices', {
      ...document,
      customerId,
      invoiceDate: '2026-01-01',
      invoiceNo: faker.string.uuid(),
      delivered: true,
    }).expect(201);
    await post('/bills', {
      ...document,
      vendorId,
      billDate: '2026-01-01',
      billNumber: faker.string.alphanumeric(10),
      open: true,
    }).expect(201);

    contactFilter = {
      receivable: { 'customers_ids[]': customerId },
      payable: { 'vendors_ids[]': vendorId },
    };
  });

  describe.each(['receivable', 'payable'])('%s', (side) => {
    it.each([
      ['2026-01-30', 100, 0],
      ['2026-01-31', 100, 0],
      ['2026-02-01', 0, 100],
    ])(
      'counts a document due on 2026-01-31 once as of %s',
      async (asDate, current, overdue) => {
        const { body } = await getReport(side, { as_date: asDate }).expect(200);
        const { total } = body.data;

        expect(total.current.amount).toBe(current);
        expect(total.aging.map((period) => period.total.amount)).toEqual([
          overdue,
          0,
          0,
        ]);
        expect(total.total.amount).toBe(100);
      },
    );

    it.each([
      '2026-01-31T12:00:00Z',
      '2026-01-31T00:30:00+02:00',
      '2026-01-30T23:30:00-05:00',
    ])('rejects %s as a cutoff', (asDate) =>
      getReport(side, { as_date: asDate }).expect(400),
    );
  });
});
