import { randomUUID } from 'node:crypto';
import * as moment from 'moment';
import { isEqual, isMatch } from 'lodash';
import type { CreateUncategorizedTransactionDTO } from '@/modules/BankingCategorize/types/BankingCategorize.types';
import type {
  PendingBankUpdate,
  UncategorizedBankTransaction,
} from '@/modules/BankingTransactions/models/UncategorizedBankTransaction';

type BankValues = Pick<PendingBankUpdate, 'amount' | 'date' | 'currencyCode'>;

/** Compare signed amounts and calendar dates in the same representation as the feed. */
function bankValues(
  row: Pick<CreateUncategorizedTransactionDTO, keyof BankValues>,
): BankValues {
  return {
    amount: Number(row.amount),
    date:
      typeof row.date === 'string'
        ? row.date
        : moment(row.date).format('YYYY-MM-DD'),
    currencyCode: row.currencyCode ?? null,
  };
}

/** Refresh descriptive bank fields without replacing missing metadata or touching user decisions. */
function descriptiveChanges(
  stored: UncategorizedBankTransaction,
  incoming: CreateUncategorizedTransactionDTO,
): Partial<UncategorizedBankTransaction> {
  const fields = {
    description: incoming.description ?? stored.description,
    payee: incoming.payee ?? stored.payee,
    referenceNo: incoming.referenceNo ?? stored.referenceNo,
  };
  return isMatch(stored, fields) ? {} : fields;
}

/** Stage material bank changes to a posting until the user decides how to handle them. */
export function categorizedBankChanges(
  stored: UncategorizedBankTransaction,
  incoming: CreateUncategorizedTransactionDTO | null,
): Partial<UncategorizedBankTransaction> {
  const previous = stored.pendingBankUpdate;
  const metadata = incoming ? descriptiveChanges(stored, incoming) : {};
  const values = bankValues(incoming ?? previous ?? stored);

  if (incoming && isEqual(bankValues(stored), values)) {
    if (!previous) return metadata;
    return {
      ...metadata,
      pendingBankUpdate: null,
      bankUpdatedAt: null,
      bankUpdateResolvedAt: null,
    };
  }

  const revision = { ...values, removed: incoming === null };
  // A replay, even with refreshed metadata, must preserve an acknowledgement.
  if (previous && isMatch(previous, revision)) return metadata;

  return {
    ...metadata,
    pendingBankUpdate: { ...revision, version: randomUUID() },
    bankUpdatedAt: new Date(),
    bankUpdateResolvedAt: null,
  };
}

/** Apply bank-owned values directly to an open row, avoiding writes for identical replays. */
export function openBankChanges(
  stored: UncategorizedBankTransaction,
  incoming: CreateUncategorizedTransactionDTO,
): Partial<UncategorizedBankTransaction> {
  const metadata = descriptiveChanges(stored, incoming);
  const values = bankValues(incoming);
  const pending = !!incoming.pending;
  const pendingPlaidTransactionId = incoming.pendingPlaidTransactionId ?? null;
  if (
    isEqual(bankValues(stored), values) &&
    pending === !!stored.pending &&
    pendingPlaidTransactionId === (stored.pendingPlaidTransactionId ?? null)
  ) {
    return metadata;
  }
  return { ...metadata, ...values, pending, pendingPlaidTransactionId };
}
