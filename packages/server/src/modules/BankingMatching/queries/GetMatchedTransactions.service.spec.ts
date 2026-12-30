import type { Knex } from 'knex';
import type { UncategorizedBankTransaction } from '@/modules/BankingTransactions/models/UncategorizedBankTransaction';
import type { GetMatchedTransactionsFilter } from '../types';
import { GetMatchedTransactions } from './GetMatchedTransactions.service';

const feed = {
  id: 3,
  date: '2026-07-02',
  amount: -12.456,
  accountId: 546,
} as UncategorizedBankTransaction;
const debit = { date: feed.date, amount: 12.456, transactionNormal: 'debit' };
const credit = { ...debit, transactionNormal: 'credit' };

/** Creates separate read-only match sources for each document type. */
function fixture() {
  const invoices = { getMatchedTransactions: jest.fn().mockResolvedValue([]) };
  const bills = { getMatchedTransactions: jest.fn().mockResolvedValue([]) };
  const expenses = { getMatchedTransactions: jest.fn().mockResolvedValue([]) };
  const journals = { getMatchedTransactions: jest.fn().mockResolvedValue([]) };
  const cashflows = { getMatchedTransactions: jest.fn().mockResolvedValue([]) };
  const query = jest.fn().mockReturnValue({
    whereIn: jest.fn().mockReturnThis(),
    throwIfNotFound: jest.fn().mockResolvedValue([feed]),
  });
  const feedModel = jest.fn().mockReturnValue({ query });
  const service = new GetMatchedTransactions(
    invoices as any,
    bills as any,
    journals as any,
    expenses as any,
    cashflows as any,
    feedModel,
  );
  return { service, invoices, bills, expenses, journals, cashflows, query };
}

/** Keeps duplicate review and the independent matching tab in agreement. */
describe('GetMatchedTransactions', () => {
  /** Reuses the caller transaction and stops once a match is found. */
  it('checks signed withdrawals at feed precision for only the selected day', async () => {
    const { service, invoices, bills, expenses, journals, cashflows, query } =
      fixture();
    const trx = {} as Knex.Transaction;
    bills.getMatchedTransactions.mockResolvedValue([
      { ...credit, amount: 12.457 },
    ]);
    expenses.getMatchedTransactions.mockResolvedValue([
      { ...credit, date: '2026-07-01' },
    ]);
    journals.getMatchedTransactions.mockResolvedValue([debit, credit]);
    expect(await service.hasPerfectMatch(feed, trx)).toBe(true);
    expect(query).not.toHaveBeenCalled();
    expect(invoices.getMatchedTransactions).not.toHaveBeenCalled();
    for (const source of [bills, expenses, journals]) {
      expect(source.getMatchedTransactions).toHaveBeenCalledWith(
        {
          fromDate: feed.date,
          toDate: feed.date,
          accountId: feed.accountId,
        },
        trx,
      );
    }
    expect(cashflows.getMatchedTransactions).not.toHaveBeenCalled();
  });

  /** The debit direction must match the positive feed amount. */
  it('reviews a same-day invoice for an incoming payment', async () => {
    const { service, invoices } = fixture();
    invoices.getMatchedTransactions.mockResolvedValue([debit]);
    expect(
      await service.hasPerfectMatch({
        ...feed,
        amount: debit.amount,
      } as UncategorizedBankTransaction),
    ).toBe(true);
  });

  /** A failed duplicate check cannot safely be treated as no match. */
  it('does not promote an opposite-side cashflow and propagates source failures', async () => {
    const { service, cashflows } = fixture();
    cashflows.getMatchedTransactions
      .mockResolvedValueOnce([debit])
      .mockRejectedValueOnce(new Error('Query failed'));
    expect(await service.hasPerfectMatch(feed)).toBe(false);
    await expect(service.hasPerfectMatch(feed)).rejects.toThrow('Query failed');
  });

  /** Covers the matching tab using the same data as the suggestion endpoint. */
  it('places a same-day expense in perfect matches and uses the selected bank for journals', async () => {
    const { service, journals, expenses } = fixture();
    journals.getMatchedTransactions.mockResolvedValue([debit]);
    expenses.getMatchedTransactions.mockResolvedValue([credit]);
    const result = await service.getMatchedTransactions(
      [feed.id],
      {} as GetMatchedTransactionsFilter,
    );
    expect(result.perfectMatches).toEqual([credit]);
    expect(result.possibleMatches).toEqual([debit]);
    expect(journals.getMatchedTransactions).toHaveBeenCalledWith({
      accountId: feed.accountId,
    });
  });
});
