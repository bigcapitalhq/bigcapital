import { faker } from '@faker-js/faker';
import { authHeaders, createCustomer, createVendor } from './_utils/gl';
import { post } from './_utils/reconciliation';
import request = require('supertest');
import { app, AuthorizationHeader, orgainzationId } from './init-app-test';

describe('Financial Statements (e2e)', () => {
  const baseQuery = {
    fromDate: '2023-01-01',
    toDate: '2023-12-31',
  };

  it('/reports/balance-sheet (GET)', () => {
    return request(app.getHttpServer())
      .get('/reports/balance-sheet')
      .query(baseQuery)
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .expect(200);
  });

  it('/reports/profit-loss-sheet (GET)', () => {
    return request(app.getHttpServer())
      .get('/reports/profit-loss-sheet')
      .query(baseQuery)
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .expect(200);
  });

  it('/reports/trial-balance-sheet (GET)', () => {
    return request(app.getHttpServer())
      .get('/reports/trial-balance-sheet')
      .query(baseQuery)
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .expect(200);
  });

  it('/reports/general-ledger (GET)', () => {
    return request(app.getHttpServer())
      .get('/reports/general-ledger')
      .query(baseQuery)
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .expect(200);
  });

  it('/reports/journal (GET)', () => {
    return request(app.getHttpServer())
      .get('/reports/journal')
      .query(baseQuery)
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .expect(200);
  });

  it('/reports/cashflow-statement (GET)', () => {
    return request(app.getHttpServer())
      .get('/reports/cashflow-statement')
      .query(baseQuery)
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .expect(200);
  });

  it('/reports/receivable-aging-summary (GET)', () => {
    return request(app.getHttpServer())
      .get('/reports/receivable-aging-summary')
      .query(baseQuery)
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .expect(200);
  });

  it('/reports/payable-aging-summary (GET)', () => {
    return request(app.getHttpServer())
      .get('/reports/payable-aging-summary')
      .query(baseQuery)
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .expect(200);
  });

  it('/reports/customer-balance-summary (GET)', () => {
    return request(app.getHttpServer())
      .get('/reports/customer-balance-summary')
      .query(baseQuery)
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .expect(200);
  });

  it('/reports/vendor-balance-summary (GET)', () => {
    return request(app.getHttpServer())
      .get('/reports/vendor-balance-summary')
      .query(baseQuery)
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .expect(200);
  });

  it.each([
    [1.23456, 1234.56],
    [1.23444, 1234.44],
    [1.234, 1234],
  ])(
    'reports the full unit rate %s on purchases and sales',
    /** Posts the same stock at the same price through both reports. */
    async (rate, amount) => {
      const item = await post('/items', {
        name: faker.string.uuid(),
        type: 'inventory',
        sellable: true,
        purchasable: true,
        inventoryAccountId: 1007,
        sellAccountId: 1026,
        costAccountId: 1019,
        costPrice: 1,
        sellPrice: 1,
      }).expect(201);
      const itemId = item.body.id;
      const entries = [{ index: 1, itemId, quantity: 1000, rate }];
      await post('/bills', {
        vendorId: await createVendor('USD'),
        billNumber: faker.string.alphanumeric(10),
        billDate: baseQuery.fromDate,
        dueDate: baseQuery.toDate,
        open: true,
        entries,
      }).expect(201);
      await post('/sale-invoices', {
        customerId: await createCustomer('USD'),
        invoiceNo: faker.string.uuid(),
        invoiceDate: baseQuery.fromDate,
        dueDate: baseQuery.toDate,
        delivered: true,
        entries,
      }).expect(201);

      /** Reads only the item created for this price. */
      const report = async (path: string) => {
        const res = await request(app.getHttpServer())
          .get(path)
          .query({ ...baseQuery, 'items_ids[]': itemId })
          .set(authHeaders())
          .expect(200);
        return res.body.data;
      };
      const average = amount / 1000;
      const sold = { quantity_sold: 1000, sold_cost: amount };
      const purchased = { quantity_purchased: 1000, purchase_cost: amount };
      expect({
        sales: await report('/reports/sales-by-items'),
        purchases: await report('/reports/purchases-by-items'),
      }).toMatchObject({
        sales: {
          items: [{ ...sold, average_sell_price: average }],
          total: sold,
        },
        purchases: {
          items: [{ ...purchased, average_cost_price: average }],
          total: purchased,
        },
      });
    },
  );

  it('/reports/sales-by-items (GET)', () => {
    return request(app.getHttpServer())
      .get('/reports/sales-by-items')
      .query(baseQuery)
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .expect(200);
  });

  it('/reports/purchases-by-items (GET)', () => {
    return request(app.getHttpServer())
      .get('/reports/purchases-by-items')
      .query(baseQuery)
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .expect(200);
  });

  it('/reports/inventory-valuation (GET)', () => {
    return request(app.getHttpServer())
      .get('/reports/inventory-valuation')
      .query(baseQuery)
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .expect(200);
  });

  it('/reports/inventory-summary (GET)', () => {
    return request(app.getHttpServer())
      .get('/reports/inventory-summary')
      .query(baseQuery)
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .expect(200);
  });

  it('/reports/inventory-item-details (GET)', () => {
    return request(app.getHttpServer())
      .get('/reports/inventory-item-details')
      .query(baseQuery)
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .expect(200);
  });

  it('/reports/sales-tax-liability-summary (GET)', () => {
    return request(app.getHttpServer())
      .get('/reports/sales-tax-liability-summary')
      .query({ ...baseQuery, basis: 'accrual' })
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .expect(200);
  });

  it('/reports/transactions-by-customers (GET)', () => {
    return request(app.getHttpServer())
      .get('/reports/transactions-by-customers')
      .query(baseQuery)
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .expect(200);
  });

  it('/reports/transactions-by-vendors (GET)', () => {
    return request(app.getHttpServer())
      .get('/reports/transactions-by-vendors')
      .query(baseQuery)
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .expect(200);
  });

  it('/reports/transactions-by-reference (GET)', () => {
    return request(app.getHttpServer())
      .get('/reports/transactions-by-reference')
      .query({
        ...baseQuery,
        referenceId: '1',
        referenceType: 'SaleInvoice',
      })
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .expect(200);
  });

  describe('comparison percentage change', () => {
    it('/reports/balance-sheet (GET) enables amount change and previous periods', () => {
      return request(app.getHttpServer())
        .get('/reports/balance-sheet')
        .query({
          ...baseQuery,
          previousPeriodPercentageChange: true,
          previousYearPercentageChange: true,
        })
        .set('organization-id', orgainzationId)
        .set('Authorization', AuthorizationHeader)
        .expect(200)
        .expect((res) => {
          expect(res.body.query.previous_period_amount_change).toBe(true);
          expect(res.body.query.previous_period).toBe(true);
          expect(res.body.query.previous_year_amount_change).toBe(true);
          expect(res.body.query.previous_year).toBe(true);
        });
    });

    it('/reports/profit-loss-sheet (GET) enables amount change and previous periods', () => {
      return request(app.getHttpServer())
        .get('/reports/profit-loss-sheet')
        .query({
          ...baseQuery,
          previousPeriodPercentageChange: true,
          previousYearPercentageChange: true,
        })
        .set('organization-id', orgainzationId)
        .set('Authorization', AuthorizationHeader)
        .expect(200)
        .expect((res) => {
          expect(res.body.query.previous_period_amount_change).toBe(true);
          expect(res.body.query.previous_period).toBe(true);
          expect(res.body.query.previous_year_amount_change).toBe(true);
          expect(res.body.query.previous_year).toBe(true);
        });
    });
  });
});
