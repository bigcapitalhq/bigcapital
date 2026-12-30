import { events } from '@/common/events/events';
import { ServiceError } from '@/modules/Items/ServiceError';
import { MatchBankTransactions } from './MatchTransactions';
import { CommandBankTransactionValidator } from '@/modules/BankingTransactions/commands/CommandCasflowValidator.service';

describe('MatchBankTransactions', () => {
  const trx = { id: 'trx' } as any;

  let uow: { withTransaction: jest.Mock };
  let eventPublisher: { emitAsync: jest.Mock };
  let matchedService: {
    getMatchedTransaction: jest.Mock;
    createMatchedTransaction: jest.Mock;
  };
  let matchedBankTransactions: { registry: { get: jest.Mock } };
  let uncategorizedBankTransactionModel: jest.Mock;
  let service: MatchBankTransactions;

  /**
   * Returns the feed rows that the matching command locks for validation.
   */
  const buildUncategorizedQuery = (transactions: any[]) => {
    const queryBuilder = Object.assign(Promise.resolve(transactions), {
      forUpdate: jest.fn(),
    });
    const chain: any = {
      whereIn: jest.fn(() => chain),
      orderBy: jest.fn(() => chain),
      withGraphFetched: jest.fn(() => chain),
      throwIfNotFound: jest.fn(() => queryBuilder),
    };
    return { query: jest.fn(() => chain) };
  };

  beforeEach(() => {
    uow = {
      withTransaction: jest.fn((callback: (trx: any) => any) => callback(trx)),
    };
    eventPublisher = {
      emitAsync: jest.fn().mockResolvedValue(undefined),
    };
    matchedService = {
      getMatchedTransaction: jest
        .fn()
        .mockResolvedValue({ amount: 100, transactionNormal: 'debit' }),
      createMatchedTransaction: jest.fn().mockResolvedValue(undefined),
    };
    matchedBankTransactions = {
      registry: { get: jest.fn(() => matchedService) },
    };
    uncategorizedBankTransactionModel = jest.fn(() =>
      buildUncategorizedQuery([
        {
          id: 1,
          amount: 100,
          isPending: false,
          excluded: false,
          matchedBankTransactions: [],
        },
      ]),
    );
    service = new MatchBankTransactions(
      uow as any,
      eventPublisher as any,
      matchedBankTransactions as any,
      uncategorizedBankTransactionModel as any,
      new CommandBankTransactionValidator(),
    );
  });

  /** A posted row cannot also consume an existing transaction. */
  it('rejects a feed row that was categorized before the match acquired its lock', async () => {
    uncategorizedBankTransactionModel.mockReturnValue(
      buildUncategorizedQuery([{ id: 1, amount: 100, categorized: true }]),
    );
    await expect(
      service.matchTransaction(1, {
        referenceType: 'SaleInvoice',
        referenceId: 5,
      }),
    ).rejects.toMatchObject({ errorType: 'TRANSACTION_ALREADY_CATEGORIZED' });
    expect(matchedService.createMatchedTransaction).not.toHaveBeenCalled();
    expect(eventPublisher.emitAsync).not.toHaveBeenCalled();
  });

  it('emits the matching and matched events on success', async () => {
    await service.matchTransaction(
      [1],
      [{ referenceType: 'SaleInvoice', referenceId: 5 }],
    );

    expect(eventPublisher.emitAsync).toHaveBeenCalledWith(
      events.bankMatch.onMatching,
      expect.anything(),
    );
    expect(eventPublisher.emitAsync).toHaveBeenCalledWith(
      events.bankMatch.onMatched,
      expect.anything(),
    );
  });

  it.each([
    { rows: [{ id: 2, amount: 100, isPending: true }], ids: [2] },
    {
      rows: [
        { id: 1, amount: 60, isPending: false },
        { id: 2, amount: 40, isPending: true },
      ],
      ids: [1, 2],
    },
  ])(
    'rejects the entire selection $ids when a transaction is pending',
    /**
     * Checks that a balanced match cannot create links or change the feed count.
     */
    async ({ rows, ids }) => {
      uncategorizedBankTransactionModel.mockReturnValue(
        buildUncategorizedQuery(rows),
      );

      await expect(
        service.matchTransaction(ids, {
          referenceType: 'SaleInvoice',
          referenceId: 5,
        }),
      ).rejects.toMatchObject({
        errorType: 'CANNOT_MATCH_PENDING_TRANSACTION',
        payload: { pendingTransactionsIds: [2] },
      });
      expect(matchedService.getMatchedTransaction).not.toHaveBeenCalled();
      expect(matchedService.createMatchedTransaction).not.toHaveBeenCalled();
      expect(eventPublisher.emitAsync).not.toHaveBeenCalled();
    },
  );

  it('rejects and skips the matched event when a matched transaction fails', async () => {
    const rawError = new Error('payment received creation failed');
    matchedService.createMatchedTransaction.mockRejectedValue(rawError);

    await expect(
      service.matchTransaction(
        [1],
        [{ referenceType: 'SaleInvoice', referenceId: 5 }],
      ),
    ).rejects.toBe(rawError);

    expect(eventPublisher.emitAsync).toHaveBeenCalledWith(
      events.bankMatch.onMatching,
      expect.anything(),
    );
    expect(eventPublisher.emitAsync).not.toHaveBeenCalledWith(
      events.bankMatch.onMatched,
      expect.anything(),
    );
  });

  it('rejects when the matched transaction is not found', async () => {
    matchedService.getMatchedTransaction.mockResolvedValue(undefined);

    await expect(
      service.matchTransaction(
        [1],
        [{ referenceType: 'SaleInvoice', referenceId: 5 }],
      ),
    ).rejects.toBeInstanceOf(ServiceError);

    expect(matchedService.createMatchedTransaction).not.toHaveBeenCalled();
    expect(eventPublisher.emitAsync).not.toHaveBeenCalled();
  });
});
