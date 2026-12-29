import { EventEmitter2, EventEmitterModule } from '@nestjs/event-emitter';
import { Test, TestingModule } from '@nestjs/testing';
import { events } from '@/common/events/events';
import { UncategorizedBankTransaction } from '@/modules/BankingTransactions/models/UncategorizedBankTransaction';
import { DeploymentMode } from '@/utils/deployment';
import { FreeTransactionUsageService } from '../access/FreeTransactionUsage.service';
import { BankTransactionUsageSubscriber } from './BankTransactionUsageSubscriber';

/** Exercises the banking events that reach the Cloud transaction counter. */
describe('BankTransactionUsageSubscriber', () => {
  let moduleRef: TestingModule;
  let emitter: EventEmitter2;
  const usage = {
    beginBatch: jest.fn(),
    track: jest.fn().mockResolvedValue(undefined),
    trackBankFeeds: jest.fn().mockResolvedValue(undefined),
    trackDelete: jest.fn().mockResolvedValue(undefined),
  };
  const trx = {};
  const feed = {
    query: jest.fn().mockReturnThis(),
    whereIn: jest.fn().mockReturnThis(),
    modify: jest.fn().mockReturnThis(),
    relatedQuery: jest.fn().mockReturnValue('matches'),
    whereNotExists: jest.fn().mockReturnThis(),
    forUpdate: jest.fn().mockReturnThis(),
    select: jest.fn().mockResolvedValue([{ id: 7 }]),
  };

  /** Registers the production listeners with an observable counter. */
  beforeAll(async () => {
    moduleRef = await Test.createTestingModule({
      imports: [EventEmitterModule.forRoot()],
      providers: [
        BankTransactionUsageSubscriber,
        { provide: FreeTransactionUsageService, useValue: usage },
        {
          provide: UncategorizedBankTransaction.name,
          useValue: jest.fn().mockReturnValue(feed),
        },
      ],
    }).compile();
    await moduleRef.init();
    emitter = moduleRef.get(EventEmitter2);
  });

  /** Releases event listeners after all cases finish. */
  afterAll(async () => {
    await moduleRef.close();
  });

  /** Isolates usage assertions from earlier events. */
  beforeEach(() => {
    jest.clearAllMocks();
    jest.replaceProperty(process, 'env', {
      ...process.env,
      DEPLOYMENT_MODE: DeploymentMode.Cloud,
    });
  });
  afterEach(jest.restoreAllMocks);

  /** Incoming Plaid and imported feed rows remain free until a user acts on them. */
  it('ignores incoming transactions, recognition and exclusions', async () => {
    await emitter.emitAsync(events.cashflow.onTransactionUncategorizedCreated, {
      trx,
      uncategorizedTransaction: { id: 7, plaidTransactionId: 'incoming' },
    });
    await emitter.emitAsync(events.plaid.onTransactionsSynced, { trx });
    await emitter.emitAsync(events.bankRecognize.onRecognized, { trx });
    await emitter.emitAsync(events.bankTransactions.onExcluded, { trx });
    await emitter.emitAsync(events.bankTransactions.onPendingRemoved, { trx });

    expect(usage.beginBatch).not.toHaveBeenCalled();
    expect(usage.track).not.toHaveBeenCalled();
    expect(usage.trackBankFeeds).not.toHaveBeenCalled();
    expect(usage.trackDelete).not.toHaveBeenCalled();
  });

  /** A failed or blocked cashflow deletion must leave its allowance untouched. */
  it('releases a manual cashflow only after deletion', async () => {
    const payload = { trx, oldCashflowTransaction: { id: 42 } };
    await emitter.emitAsync(events.cashflow.onTransactionDeleting, payload);
    expect(usage.trackDelete).not.toHaveBeenCalled();

    await emitter.emitAsync(events.cashflow.onTransactionDeleted, {
      ...payload,
      cashflowTransactionId: 42,
    });
    expect(usage.trackDelete).toHaveBeenCalledTimes(1);
    expect(usage.trackDelete).toHaveBeenCalledWith(
      trx,
      'CashflowTransaction',
      42,
    );
  });

  /** A standalone cashflow uses its own ID even if a client supplies feed metadata. */
  it('tracks a manually created cashflow', async () => {
    await emitter.emitAsync(events.cashflow.onTransactionCreated, {
      trx,
      cashflowTransaction: { id: 42 },
      newTransactionDTO: { uncategorizedTransactionId: 7 },
    });

    expect(usage.beginBatch).not.toHaveBeenCalled();
    expect(usage.track).toHaveBeenCalledWith(trx, 'CashflowTransaction', 42);
    expect(usage.trackBankFeeds).not.toHaveBeenCalled();
  });

  /** Categorization carries the same transaction as the generated cashflow. */
  it('identifies each feed row in a grouped categorization', async () => {
    const cashflowTransaction = { id: 42 };
    const uncategorizedTransactions = [{ id: 7 }, { id: 8 }, { id: 7 }];
    await emitter.emitAsync(events.cashflow.onTransactionCategorizing, {
      trx,
      oldUncategorizedTransactions: uncategorizedTransactions,
    });
    expect(usage.beginBatch).toHaveBeenCalledWith(trx);
    expect(usage.track).not.toHaveBeenCalled();

    await emitter.emitAsync(events.cashflow.onTransactionCreated, {
      trx,
      cashflowTransaction,
    });
    expect(usage.track).toHaveBeenCalledWith(trx, 'CashflowTransaction', 42);
    expect(usage.trackBankFeeds).not.toHaveBeenCalled();

    await emitter.emitAsync(events.cashflow.onTransactionCategorized, {
      trx,
      cashflowTransaction,
      uncategorizedTransactions,
    });

    expect(usage.beginBatch).toHaveBeenCalledTimes(1);
    expect(usage.trackBankFeeds).toHaveBeenCalledTimes(1);
    expect(usage.trackBankFeeds).toHaveBeenCalledWith(trx, [7, 8]);
  });

  /** Undoing one cashflow restores all feed rows that originally generated it. */
  it('releases each distinct row in an uncategorized group', async () => {
    feed.select.mockResolvedValueOnce([{ id: 7 }, { id: 8 }]);
    const payload = { trx, uncategorizedTransactionId: 7 };
    await emitter.emitAsync(
      events.cashflow.onTransactionUncategorizing,
      payload,
    );
    expect(usage.trackDelete).not.toHaveBeenCalled();

    await emitter.emitAsync(events.cashflow.onTransactionUncategorized, {
      ...payload,
      uncategorizedTransactions: [{ id: 7 }, { id: 8 }, { id: 7 }],
    });
    expect(feed.query).toHaveBeenCalledWith(trx);
    expect(feed.whereIn).toHaveBeenCalledWith('id', [7, 8]);
    expect(feed.relatedQuery).toHaveBeenCalledWith(
      'matchedBankTransactions',
      trx,
    );
    expect(feed.whereNotExists).toHaveBeenCalledWith('matches');
    expect(usage.trackDelete).toHaveBeenCalledTimes(2);
    expect(usage.trackDelete).toHaveBeenCalledWith(trx, 'BankFeed', 7);
    expect(usage.trackDelete).toHaveBeenCalledWith(trx, 'BankFeed', 8);
  });

  /** A match with several accounting documents consumes one slot per feed row. */
  it('tracks only distinct feed IDs when a match succeeds', async () => {
    const match = {
      trx,
      uncategorizedTransactionIds: [7, 7],
      matchedTransactions: [
        { referenceType: 'SaleInvoice', referenceId: 2 },
        { referenceType: 'SaleInvoice', referenceId: 3 },
      ],
    };
    await emitter.emitAsync(events.bankMatch.onMatching, match);
    expect(usage.beginBatch).toHaveBeenCalledWith(trx);
    expect(usage.trackBankFeeds).not.toHaveBeenCalled();
    await emitter.emitAsync(events.bankMatch.onMatched, match);

    expect(usage.beginBatch).toHaveBeenCalledTimes(1);
    expect(usage.track).not.toHaveBeenCalled();
    expect(usage.trackBankFeeds).toHaveBeenCalledTimes(1);
    expect(usage.trackBankFeeds).toHaveBeenCalledWith(trx, [7]);
  });

  /** Removing all links for one matched feed row releases only that feed row. */
  it('releases a matched feed row only after unmatching', async () => {
    const payload = { trx, uncategorizedTransactionId: 7 };
    await emitter.emitAsync(events.bankMatch.onUnmatching, payload);
    expect(usage.trackDelete).not.toHaveBeenCalled();

    await emitter.emitAsync(events.bankMatch.onUnmatched, payload);
    expect(usage.trackDelete).toHaveBeenCalledTimes(1);
    expect(usage.trackDelete).toHaveBeenCalledWith(trx, 'BankFeed', 7);
  });

  /** A row with a remaining categorization still occupies its original slot. */
  it('keeps usage when unmatching a categorized row', async () => {
    feed.select.mockResolvedValueOnce([]);
    await emitter.emitAsync(events.bankMatch.onUnmatched, {
      trx,
      uncategorizedTransactionId: 7,
    });
    expect(feed.modify).toHaveBeenCalledWith('notCategorized');
    expect(usage.trackDelete).not.toHaveBeenCalled();
  });

  it.each([
    [
      events.cashflow.onTransactionCreated,
      'track',
      { cashflowTransaction: { id: 42 } },
    ],
    [
      events.cashflow.onTransactionDeleted,
      'trackDelete',
      { cashflowTransactionId: 42 },
    ],
    [
      events.cashflow.onTransactionCategorized,
      'trackBankFeeds',
      { uncategorizedTransactions: [{ id: 7 }] },
    ],
  ] as const)(
    'propagates asynchronous usage failures from %s',
    /**
     * Cashflow writes must finish the usage operation before the command can commit.
     */
    async (event, method, payload) => {
      const error = new Error('Bank transaction usage failed');
      usage[method].mockRejectedValueOnce(error);
      await expect(emitter.emitAsync(event, { trx, ...payload })).rejects.toBe(
        error,
      );
    },
  );

  /** A failed release must roll back the matching change. */
  it('propagates counter failures to the unmatching command', async () => {
    const error = new Error('Unable to release bank transaction usage');
    usage.trackDelete.mockImplementationOnce(
      /**
       * Simulates a failed release inside the transaction.
       */
      async () => {
        throw error;
      },
    );

    await expect(
      emitter.emitAsync(events.bankMatch.onUnmatched, {
        trx,
        uncategorizedTransactionId: 7,
      }),
    ).rejects.toBe(error);
  });

  /** A failed counter update must reject the match so the unit of work can roll it back. */
  it('propagates counter failures to the matching command', async () => {
    const error = new Error('Unable to record bank transaction usage');
    usage.trackBankFeeds.mockImplementationOnce(
      /**
       * Simulates a failed registration inside the transaction.
       */
      async () => {
        throw error;
      },
    );

    await expect(
      emitter.emitAsync(events.bankMatch.onMatched, {
        trx,
        uncategorizedTransactionIds: [7],
      }),
    ).rejects.toBe(error);
  });
});
