import request = require('supertest');
import { app, AuthorizationHeader, orgainzationId } from './init-app-test';
import { faker } from '@faker-js/faker';
import { authHeaders } from './_utils/gl';

let customerId;
let itemId;

const requestCreditNote = () => ({
  customerId: customerId,
  creditNoteDate: '2020-02-02',
  branchId: 1,
  warehouseId: 1,
  entries: [
    {
      index: 1,
      itemId: itemId,
      quantity: 1,
      rate: 1000,
      description: "It's description here.",
    },
  ],
  discount: '100',
  discountType: 'amount',
});

/**
 * Creates an unpublished credit note for the full line amount.
 */
async function createDraftCreditNote(): Promise<number> {
  const res = await request(app.getHttpServer())
    .post('/credit-notes')
    .set(authHeaders())
    .send({ ...requestCreditNote(), open: false, discount: 0 })
    .expect(201);

  return res.body.id;
}

describe('Credit Notes (e2e)', () => {
  beforeAll(async () => {
    await request(app.getHttpServer())
      .put('/transactions-locking/cancel-lock')
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .send({ reason: 'Cancel lock for e2e test' });

    const customer = await request(app.getHttpServer())
      .post('/customers')
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .send({
        displayName: 'Test Customer',
        customerType: 'business',
        currencyCode: 'USD',
      });

    customerId = customer.body.id;

    const item = await request(app.getHttpServer())
      .post('/items')
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .send({
        name: `${faker.commerce.productName()} ${Date.now()}-${faker.string.alphanumeric({ length: 4 })}`,
        type: 'service',
        sellable: true,
        purchasable: true,
        sellAccountId: 1026,
        costAccountId: 1019,
        costPrice: 100,
        sellPrice: 100,
      });
    itemId = parseInt(item.body.id, 10);
  });

  it('/credit-notes (POST)', () => {
    return request(app.getHttpServer())
      .post('/credit-notes')
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .send(requestCreditNote())
      .expect(201);
  });

  it('/credit-notes (POST) with a description-only line', async () => {
    const response = await request(app.getHttpServer())
      .post('/credit-notes')
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .send({
        ...requestCreditNote(),
        entries: [
          {
            index: 1,
            description: 'Consulting services',
            quantity: 1,
            rate: 1000,
            sellAccountId: 1026,
          },
        ],
      })
      .expect(201);

    const creditNote = await request(app.getHttpServer())
      .get(`/credit-notes/${response.body.id}`)
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .expect(200);

    expect(creditNote.body.entries[0].item_id).toBeNull();
    expect(creditNote.body.entries[0].sell_account_id).toBe(1026);
  });

  it('/credit-notes/:id (DELETE)', async () => {
    const response = await request(app.getHttpServer())
      .post('/credit-notes')
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .send(requestCreditNote());
    const creditNoteId = response.body.id;

    return request(app.getHttpServer())
      .delete(`/credit-notes/${creditNoteId}`)
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .expect(200);
  });

  it('/credit-notes/:id (PUT)', async () => {
    const creditNote = requestCreditNote();
    const response = await request(app.getHttpServer())
      .post('/credit-notes')
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .send(creditNote);
    const creditNoteId = response.body.id;

    return request(app.getHttpServer())
      .put(`/credit-notes/${creditNoteId}`)
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .send(creditNote)
      .expect(200);
  });

  it('/credit-notes/:id/open (POST)', async () => {
    const response = await request(app.getHttpServer())
      .post('/credit-notes')
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .send(requestCreditNote());
    const creditNoteId = response.body.id;

    return request(app.getHttpServer())
      .put(`/credit-notes/${creditNoteId}/open`)
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .expect(200);
  });

  /** Submits the same application before and after opening the note. */
  it('only reduces the invoice balance when a published credit note is applied', async () => {
    const api = request(app.getHttpServer());
    const creditPath = `/credit-notes/${await createDraftCreditNote()}`;
    const invoice = await api
      .post('/sale-invoices')
      .set(authHeaders())
      .send({
        customerId,
        invoiceDate: '2020-02-01',
        dueDate: '2020-03-01',
        invoiceNo: faker.string.uuid(),
        delivered: true,
        branchId: 1,
        warehouseId: 1,
        entries: [{ index: 1, itemId, quantity: 1, rate: 1000 }],
      })
      .expect(201);
    const invoiceId = invoice.body.id;

    /**
     * Applies a partial credit to the delivered invoice.
     */
    const applyCredit = () =>
      api
        .post(`${creditPath}/apply-invoices`)
        .set(authHeaders())
        .send({ entries: [{ invoiceId, amount: 400 }] });

    /**
     * Reads the saved invoice totals after each application attempt.
     */
    const getInvoice = () =>
      api.get(`/sale-invoices/${invoiceId}`).set(authHeaders()).expect(200);

    const rejected = await applyCredit().expect(400);
    expect(rejected.body.errors[0].type).toBe('CREDIT_NOTE_NOT_PUBLISHED');
    const unchanged = await getInvoice();
    expect(Number(unchanged.body.credited_amount)).toBe(0);
    expect(Number(unchanged.body.due_amount)).toBe(1000);
    await api
      .get(`${creditPath}/applied-invoices`)
      .set(authHeaders())
      .expect(200, []);

    await api.put(`${creditPath}/open`).set(authHeaders()).expect(200);
    await applyCredit().expect(201);
    const credited = await getInvoice();
    expect(Number(credited.body.credited_amount)).toBe(400);
    expect(Number(credited.body.due_amount)).toBe(600);
    const note = await api.get(creditPath).set(authHeaders()).expect(200);
    expect(Number(note.body.credits_remaining)).toBe(600);
  });

  /** Checks both the refund history and the saved credit note balance. */
  it('rejects refunds against a draft credit note without consuming credit', async () => {
    const api = request(app.getHttpServer());
    const creditPath = `/credit-notes/${await createDraftCreditNote()}`;
    const rejected = await api
      .post(`${creditPath}/refunds`)
      .set(authHeaders())
      .send({ fromAccountId: 1000, amount: 400, date: '2020-02-03' })
      .expect(400);

    expect(rejected.body.errors[0].type).toBe('CREDIT_NOTE_NOT_PUBLISHED');
    await api.get(`${creditPath}/refunds`).set(authHeaders()).expect(200, []);
    const note = await api.get(creditPath).set(authHeaders()).expect(200);
    expect(Number(note.body.refunded_amount)).toBe(0);
    expect(Number(note.body.credits_remaining)).toBe(1000);
  });
});
