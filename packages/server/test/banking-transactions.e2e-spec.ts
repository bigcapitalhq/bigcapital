import request = require('supertest');
import { faker } from '@faker-js/faker';
import { Account } from '@/modules/Accounts/models/Account.model';
import { AccountTransaction } from '@/modules/Accounts/models/AccountTransaction.model';
import { BankTransactionGL } from '@/modules/BankingTransactions/commands/BankTransactionGL';
import { BankTransaction } from '@/modules/BankingTransactions/models/BankTransaction';
import { Setting } from '@/modules/Settings/models/Setting';
import { getTenantDb, post } from './_utils/reconciliation';
import { app, AuthorizationHeader, orgainzationId } from './init-app-test';

/** Builds a contribution against the seeded cash and equity accounts. */
const createOwnerContributionTransaction = () => ({
  date: '2024-01-01',
  transactionNumber: faker.string.alphanumeric(10),
  referenceNo: faker.string.alphanumeric(8),
  transactionType: 'owner_contribution',
  description: faker.lorem.sentence(),
  amount: faker.number.float({ min: 100, max: 10000, precision: 2 }),
  /*
   * exchangeRate: 1,
   * currencyCode: 'USD',
   */
  creditAccountId: 1014,
  cashflowAccountId: 1000,
  publish: true,
  branchId: 1,
  // plaidTransactionId: faker.string.uuid()
});

describe('Banking Transactions (e2e)', () => {
  it.each([
    ['cashflow insertion', BankTransaction.prototype, '$afterInsert'],
    ['journal insertion', AccountTransaction.prototype, '$afterInsert'],
    ['balance update', Account.prototype, '$afterUpdate'],
    ['number increment', Setting.prototype, '$afterUpdate'],
  ] as const)(
    'rolls back a published cashflow on failure during %s',
    /** Fails one posting step and checks the committed state outside the request. */
    async (step, target, method) => {
      const db = await getTenantDb();
      const transaction = {
        ...createOwnerContributionTransaction(),
        transactionNumber: undefined,
      };
      const { referenceNo, cashflowAccountId, creditAccountId } = transaction;
      /** Reads both account balances and the next automatic cashflow number. */
      const postingState = async () => ({
        accounts: await Account.query(db)
          .whereIn('id', [cashflowAccountId, creditAccountId])
          .orderBy('id')
          .select('id', 'amount'),
        number: await Setting.query(db)
          .findOne({ group: 'cashflow', key: 'next_number' })
          .select('value')
          .throwIfNotFound(),
      });
      const before = await postingState();
      const failure = jest.spyOn(target, method).mockImplementationOnce(
        /** Simulates a failure before the posting can commit. */
        () => {
          throw new Error(`Failed during ${step}`);
        },
      );
      try {
        await post('/banking/transactions', transaction).expect(500);
        expect(failure).toHaveBeenCalled();
        expect(
          await BankTransaction.query(db).where({ referenceNo }),
        ).toHaveLength(0);
        expect(
          await AccountTransaction.query(db).where({
            referenceNumber: referenceNo,
          }),
        ).toHaveLength(0);
        expect(await postingState()).toEqual(before);
      } finally {
        failure.mockRestore();
      }
    },
  );

  /** A draft never needs a journal, but a published cashflow must have one. */
  it('saves only the draft when journal construction fails', async () => {
    const db = await getTenantDb();
    const transaction = createOwnerContributionTransaction();
    const journal = jest
      .spyOn(BankTransactionGL.prototype, 'getCashflowLedger')
      .mockImplementationOnce(
        /** Reproduces a synchronous error while constructing the journal. */
        () => {
          throw new Error('Journal construction failed');
        },
      );
    try {
      const draft = await post('/banking/transactions', {
        ...transaction,
        transactionNumber: undefined,
        publish: false,
      }).expect(201);
      expect(journal).not.toHaveBeenCalled();
      await post('/banking/transactions', transaction).expect(500);
      expect(journal).toHaveBeenCalledTimes(1);
      expect(
        await BankTransaction.query(db).where({
          referenceNo: transaction.referenceNo,
        }),
      ).toMatchObject([{ id: draft.body.id, isPublished: false }]);
      expect(
        await AccountTransaction.query(db).where({
          referenceNumber: transaction.referenceNo,
        }),
      ).toHaveLength(0);
    } finally {
      journal.mockRestore();
    }
  });

  /** Checks that successful publication posts the contribution exactly once. */
  it('/banking/transactions (POST) writes one balanced journal', async () => {
    const transaction = createOwnerContributionTransaction();
    const { body } = await post('/banking/transactions', transaction).expect(
      201,
    );
    const entries = await AccountTransaction.query(await getTenantDb())
      .where({ referenceType: 'CashflowTransaction', referenceId: body.id })
      .orderBy('index');
    expect(entries).toMatchObject([
      {
        accountId: transaction.cashflowAccountId,
        debit: transaction.amount,
        credit: 0,
      },
      {
        accountId: transaction.creditAccountId,
        credit: transaction.amount,
        debit: 0,
      },
    ]);
  });

  it('/banking/transactions/:id (GET)', async () => {
    const transaction = createOwnerContributionTransaction();
    const response = await request(app.getHttpServer())
      .post('/banking/transactions')
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .send(transaction)
      .expect(201);

    const transactionId = response.body.id;

    return request(app.getHttpServer())
      .get(`/banking/transactions/${transactionId}`)
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .expect(200);
  });

  it('/banking/transactions/:id (DELETE)', async () => {
    const transaction = createOwnerContributionTransaction();
    const response = await request(app.getHttpServer())
      .post('/banking/transactions')
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .send(transaction)
      .expect(201);

    const transactionId = response.body.id;

    return request(app.getHttpServer())
      .delete(`/banking/transactions/${transactionId}`)
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .expect(200);
  });
});
