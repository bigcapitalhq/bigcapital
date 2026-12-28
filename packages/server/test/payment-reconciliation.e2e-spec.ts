import { randomUUID } from 'node:crypto';
import { EventEmitter2 } from '@nestjs/event-emitter';
import type { Knex } from 'knex';
import request = require('supertest');
import { events } from '@/common/events/events';
import { AccountTransaction } from '@/modules/Accounts/models/AccountTransaction.model';
import { BankReconciliation } from '@/modules/BankingReconciliation/models/BankReconciliation';
import { BillPayment } from '@/modules/BillPayments/models/BillPayment';
import { LedgerStorageService } from '@/modules/Ledger/LedgerStorage.service';
import { PaymentReceived } from '@/modules/PaymentReceived/models/PaymentReceived';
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

describe.each(['PaymentReceive', 'BillPayment'])(
  'Reconciled %s (e2e)',
  /**
   * Exercises the same lock and rollback behavior on incoming and outgoing payments.
   */
  (referenceType) => {
    const incoming = referenceType === 'PaymentReceive';
    const path = incoming ? '/payments-received' : '/bill-payments';
    const documentPath = incoming ? '/sale-invoices' : '/bills';
    const paymentEvents = incoming ? events.paymentReceive : events.billPayment;
    const paymentDate = '2034-03-12';
    const sign = incoming ? 1 : -1;
    let db: Knex;
    let bankId: number;
    let contactId: number;
    let documentId: number;
    let paymentId: number;
    let reconciliationId: number;

    /**
     * Allocates a payment to our invoice or bill.
     */
    const paymentBody = (paymentAmount: number) => ({
      paymentDate,
      branchId: 1,
      ...(incoming
        ? {
            customerId: contactId,
            depositAccountId: bankId,
            paymentReceiveNo: randomUUID(),
            entries: [{ index: 1, invoiceId: documentId, paymentAmount }],
          }
        : {
            vendorId: contactId,
            paymentAccountId: bankId,
            paymentNumber: randomUUID(),
            entries: [{ billId: documentId, paymentAmount }],
          }),
    });

    /**
     * Reads the stored payment, allocations, parent balance, postings and statement link.
     */
    const state = async () => {
      const document = await db(incoming ? 'sales_invoices' : 'bills')
        .where({ id: documentId })
        .first('paymentAmount');
      const bank = await db('accounts').where({ id: bankId }).first('amount');
      return {
        payment: incoming
          ? await PaymentReceived.query(db)
              .findById(paymentId)
              .withGraphFetched('entries')
          : await BillPayment.query(db)
              .findById(paymentId)
              .withGraphFetched('entries'),
        paid: Number(document.paymentAmount),
        bankBalance: Number(bank.amount),
        entries: await AccountTransaction.query(db)
          .where({ referenceType, referenceId: paymentId })
          .orderBy('id'),
        statement: await BankReconciliation.query(db)
          .findById(reconciliationId)
          .withGraphFetched('transactions'),
      };
    };

    /**
     * Issues a tenant-scoped deletion.
     */
    const remove = (url: string) =>
      request(app.getHttpServer()).delete(url).set(authHeaders());

    /** Creates a bank account and an unpaid document for the payment type. */
    beforeAll(async () => {
      db = await getTenantDb();
      bankId = await createBankAccount();
      const currency = await getBaseCurrency();
      contactId = incoming
        ? await createCustomer(currency)
        : await createVendor(currency);
      const itemId = await createServiceItem();
      const document = await post(documentPath, {
        branchId: 1,
        warehouseId: 1,
        dueDate: '2034-04-12',
        entries: [
          { index: 1, itemId, quantity: 1, rate: 200, description: 'Service' },
        ],
        ...(incoming
          ? {
              customerId: contactId,
              invoiceDate: paymentDate,
              invoiceNo: randomUUID(),
              delivered: true,
            }
          : {
              vendorId: contactId,
              billDate: paymentDate,
              billNumber: randomUUID(),
              open: true,
            }),
      }).expect(201);
      documentId = document.body.id;
    });

    /** Clears the accrual bank line while leaving the cash-basis copy unselected. */
    beforeEach(async () => {
      const created = await post(path, paymentBody(72)).expect(201);
      paymentId = created.body.id;
      reconciliationId = await reconcileEntry(
        bankId,
        paymentDate,
        sign * 72,
        referenceType,
        paymentId,
        2,
      );
    });

    /** Removes our statements and reverses payments before the next case. */
    afterEach(async () => {
      jest.restoreAllMocks();
      if (!bankId) return;
      await BankReconciliation.query(db).where({ accountId: bankId }).delete();
      const payments = incoming
        ? await PaymentReceived.query(db).where('depositAccountId', bankId)
        : await BillPayment.query(db).where('paymentAccountId', bankId);
      for (const payment of payments) {
        await remove(`${path}/${payment.id}`).expect(200);
      }
    });

    /** Reverses the document and removes the isolated bank account. */
    afterAll(async () => {
      if (documentId) await remove(`${documentPath}/${documentId}`).expect(200);
      if (bankId) await remove(`/accounts/${bankId}`).expect(200);
    });

    it.each(['edit', 'delete'])(
      'blocks %s before side effects and allows it after undo',
      /**
       * Checks both the command guard and a lock discovered during GL reversal.
       */
      async (operation) => {
        const saved = await state();
        expect(saved).toMatchObject({
          payment: { amount: 72, entries: [{ paymentAmount: 72 }] },
          paid: 72,
          bankBalance: sign * 72,
        });
        const url = `${path}/${paymentId}`;
        const edit = paymentBody(95);
        /**
         * Repeats the same request before and after reopening the reconciliation.
         */
        const mutate = () =>
          operation === 'edit'
            ? request(app.getHttpServer())
                .put(url)
                .set(authHeaders())
                .send(edit)
            : remove(url);
        const emit = jest.spyOn(app.get(EventEmitter2), 'emitAsync');
        const event =
          operation === 'edit'
            ? paymentEvents.onEditing
            : paymentEvents.onDeleting;
        await expectLocked(mutate(), reconciliationId);
        expect(emit).not.toHaveBeenCalledWith(event, expect.anything());
        expect(await state()).toEqual(saved);

        jest
          .spyOn(
            LedgerStorageService.prototype,
            'validateReferenceNotReconciled',
          )
          .mockResolvedValueOnce(undefined);
        await expectLocked(mutate(), reconciliationId);
        expect(emit).toHaveBeenCalledWith(event, expect.anything());
        expect(await state()).toEqual(saved);

        await undoReconciliation(reconciliationId);
        await mutate().expect(200);
        const updated = await state();
        const amount = operation === 'edit' ? 95 : 0;
        expect(updated.paid).toBe(amount);
        expect(updated.bankBalance).toBeCloseTo(sign * amount, 2);
        expect(updated.statement.transactions).toEqual([]);
        if (operation === 'delete') {
          expect(updated.payment).toBeUndefined();
          expect(updated.entries).toEqual([]);
        } else {
          expect(updated.payment.amount).toBe(amount);
        }
      },
    );

    /** Exercises mixed bulk deletion on two payments for the same bank and document. */
    it('allows a new payment and skips only the reconciled payment', async () => {
      const saved = await state();
      const other = await post(path, paymentBody(25)).expect(201);
      const ids = [paymentId, other.body.id];
      const preview = await post(`${path}/validate-bulk-delete`, {
        ids,
      }).expect(201);
      expect(preview.body).toMatchObject({
        deletable_ids: [other.body.id],
        non_deletable_ids: [paymentId],
      });
      expect((await state()).paid).toBe(97);
      await expectLocked(
        post(`${path}/bulk-delete`, { ids: [paymentId] }),
        reconciliationId,
      );
      await post(`${path}/bulk-delete`, { ids, skipUndeletable: true }).expect(
        201,
      );
      expect(await state()).toEqual(saved);
    });
  },
);
