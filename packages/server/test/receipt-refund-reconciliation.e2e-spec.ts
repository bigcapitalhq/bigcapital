import { faker } from '@faker-js/faker';
import { EventEmitter2 } from '@nestjs/event-emitter';
import type { Knex } from 'knex';
import request = require('supertest');
import { events } from '@/common/events/events';
import { AccountTransaction } from '@/modules/Accounts/models/AccountTransaction.model';
import { BankReconciliation } from '@/modules/BankingReconciliation/models/BankReconciliation';
import { LedgerStorageService } from '@/modules/Ledger/LedgerStorage.service';
import { SaleReceipt } from '@/modules/SaleReceipts/models/SaleReceipt';
import {
  authHeaders,
  createCustomer,
  createServiceItem,
  createVendor,
  getBaseCurrency,
} from './_utils/gl';
import {
  createBankAccount,
  expectLocked,
  getTenantDb,
  post,
  reconcileEntry,
  undoReconciliation,
} from './_utils/reconciliation';
import { app } from './init-app-test';

/** Exercises receipt and refund mutations against real completed bank statements. */
describe('Reconciled sales receipts and refunds (e2e)', () => {
  const date = '2034-03-10';
  let db: Knex;
  let bankId: number;
  let customerId: number;
  let vendorId: number;
  let itemId: number;

  /**
   * Deletes the requested document through its public API.
   */
  const remove = (path: string) =>
    request(app.getHttpServer()).delete(path).set(authHeaders());

  /**
   * Builds a single service line for a receipt or credit.
   */
  const items = (rate: number) => ({
    branchId: 1,
    warehouseId: 1,
    entries: [{ index: 1, itemId, quantity: 1, rate, description: 'Service' }],
  });

  /**
   * Reads the original GL IDs and amounts together with their reconciliation links.
   */
  const postings = async (referenceType: string, referenceId: number) => ({
    entries: await AccountTransaction.query(db)
      .where({ referenceType, referenceId })
      .orderBy('id'),
    links: await db('bank_reconciliation_transactions').where({
      referenceType,
      referenceId,
    }),
    bank: await db('accounts').where({ id: bankId }).first('amount'),
  });

  /** Creates both kinds of contacts in the tenant's base currency. */
  beforeAll(async () => {
    db = await getTenantDb();
    const currency = await getBaseCurrency();
    customerId = await createCustomer(currency);
    vendorId = await createVendor(currency);
    itemId = await createServiceItem();
    bankId = await createBankAccount();
  });

  /** Clears the reopened draft so the next test can use the same bank and date. */
  afterEach(async () => {
    jest.restoreAllMocks();
    if (bankId) {
      await BankReconciliation.query(db).where({ accountId: bankId }).delete();
    }
  });

  /** Removes the bank after its test documents have been reversed. */
  afterAll(async () => {
    if (bankId) await remove(`/accounts/${bankId}`).expect(200);
  });

  /** Verifies receipt edits, single deletion and both bulk deletion modes. */
  it('protects a cleared deposit while allowing another receipt in the same period', async () => {
    const receipt = {
      customerId,
      depositAccountId: bankId,
      receiptDate: date,
      receiptNumber: faker.string.uuid(),
      closed: true,
      ...items(72),
    };
    const created = await post('/sale-receipts', {
      ...receipt,
      closed: false,
    }).expect(201);
    const id = created.body.id;
    const path = `/sale-receipts/${id}`;
    await post(`${path}/close`, {}).expect(201);
    const reconciliationId = await reconcileEntry(
      bankId,
      date,
      72,
      'SaleReceipt',
      id,
      1,
    );
    /**
     * Reads both the receipt graph and its bank postings after each request.
     */
    const state = async () => ({
      receipt: await SaleReceipt.query(db)
        .findById(id)
        .withGraphFetched('entries'),
      ...(await postings('SaleReceipt', id)),
    });
    /**
     * Replays the same edit after the statement is reopened.
     */
    const edit = () =>
      request(app.getHttpServer())
        .put(path)
        .set(authHeaders())
        .send({
          ...receipt,
          ...items(95),
        });

    const saved = await state();
    const emit = jest.spyOn(app.get(EventEmitter2), 'emitAsync');
    await expectLocked(edit(), reconciliationId);
    await expectLocked(remove(path), reconciliationId);
    expect(emit).not.toHaveBeenCalledWith(
      events.saleReceipt.onEditing,
      expect.anything(),
    );
    expect(emit).not.toHaveBeenCalledWith(
      events.saleReceipt.onDeleting,
      expect.anything(),
    );
    expect(await state()).toEqual(saved);

    // Force the GL rewrite to discover the lock after the receipt was changed.
    jest
      .spyOn(LedgerStorageService.prototype, 'validateReferenceNotReconciled')
      .mockResolvedValueOnce(undefined);
    await expectLocked(edit(), reconciliationId);
    expect(await state()).toEqual(saved);

    const other = await post('/sale-receipts', {
      ...receipt,
      receiptNumber: faker.string.uuid(),
    }).expect(201);
    const ids = [id, other.body.id];
    const preview = await post('/sale-receipts/validate-bulk-delete', {
      ids,
    }).expect(201);
    expect(preview.body).toMatchObject({
      deletable_ids: [other.body.id],
      non_deletable_ids: [id],
    });
    await expectLocked(
      post('/sale-receipts/bulk-delete', { ids: [id] }),
      reconciliationId,
    );
    await post('/sale-receipts/bulk-delete', {
      ids,
      skipUndeletable: true,
    }).expect(201);
    expect(await SaleReceipt.query(db).findById(other.body.id)).toBeUndefined();
    expect(await state()).toEqual(saved);

    await undoReconciliation(reconciliationId);
    await edit().expect(200);
    expect((await state()).receipt.amount).toBe(95);
    await remove(path).expect(200);
  });

  it.each(['RefundCreditNote', 'RefundVendorCredit'])(
    'locks only the cleared %s and preserves the parent refunded amount',
    /**
     * Deletes an independent refund while the original remains locked.
     */
    async (type) => {
      const customer = type === 'RefundCreditNote';
      const path = customer ? '/credit-notes' : '/vendor-credits';
      const parent = await post(path, {
        ...items(200),
        open: true,
        ...(customer
          ? { customerId, creditNoteDate: date }
          : {
              vendorId,
              vendorCreditDate: date,
              vendorCreditNumber: faker.string.uuid(),
              exchangeRate: 1,
            }),
      }).expect(201);
      const parentId = parent.body.id;
      /**
       * Creates one refund on the shared credit and bank account.
       */
      const refund = (amount: number) =>
        post(`${path}/${parentId}/${customer ? 'refunds' : 'refund'}`, {
          ...(customer
            ? { fromAccountId: bankId }
            : { depositAccountId: bankId }),
          date,
          amount,
          exchangeRate: 1,
          description: 'Refund',
          referenceNo: faker.string.uuid(),
        }).expect(201);
      const original = await refund(72);
      const id = original.body.id;
      const refundPath = `${path}/refunds/${id}`;
      const reconciliationId = await reconcileEntry(
        bankId,
        date,
        customer ? -72 : 72,
        type,
        id,
        2,
      );
      /**
       * Checks the refund, credit total, account balance, ledger and statement together.
       */
      const state = async () => ({
        refund: await db(
          customer
            ? 'refund_credit_note_transactions'
            : 'refund_vendor_credit_transactions',
        )
          .where({ id })
          .first(),
        parent: await db(customer ? 'credit_notes' : 'vendor_credits')
          .where({ id: parentId })
          .first('refundedAmount'),
        ...(await postings(type, id)),
      });
      const saved = await state();
      expect(saved).toMatchObject({
        refund: { amount: 72 },
        parent: { refundedAmount: 72 },
      });
      const other = await refund(25);
      await remove(`${path}/refunds/${other.body.id}`).expect(200);
      expect(await state()).toEqual(saved);

      const emit = jest.spyOn(app.get(EventEmitter2), 'emitAsync');
      await expectLocked(remove(refundPath), reconciliationId);
      const before = customer
        ? events.creditNote.onRefundDelete
        : events.vendorCredit.onRefundDelete;
      expect(emit).not.toHaveBeenCalledWith(before, expect.anything());
      expect(await state()).toEqual(saved);

      // The GL reversal must still abort the transaction if the initial check passes.
      jest
        .spyOn(LedgerStorageService.prototype, 'validateReferenceNotReconciled')
        .mockResolvedValueOnce(undefined);
      await expectLocked(remove(refundPath), reconciliationId);
      expect(emit).toHaveBeenCalledWith(before, expect.anything());
      expect(await state()).toEqual(saved);
      await undoReconciliation(reconciliationId);
      await remove(refundPath).expect(200);
      expect(await state()).toMatchObject({
        refund: undefined,
        parent: { refundedAmount: 0 },
        entries: [],
        links: [],
      });
      await remove(`${path}/${parentId}`).expect(200);
    },
  );
});
