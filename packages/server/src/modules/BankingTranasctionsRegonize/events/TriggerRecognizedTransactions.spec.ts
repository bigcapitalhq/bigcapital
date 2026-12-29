import type { Queue } from 'bullmq';
import type { IImportFileCommitedEventPayload } from '@/modules/Import/interfaces';
import type { TenancyContext } from '@/modules/Tenancy/TenancyContext.service';
import { RecognizeUncategorizedTransactionsJob } from '../_types';
import { TriggerRecognizedTransactionsSubscriber } from './TriggerRecognizedTransactions';

const bankImport: IImportFileCommitedEventPayload = {
  importId: 'statement.csv',
  params: { accountId: '15', batch: 'statement-batch' },
  meta: {
    resource: 'UncategorizedBankTransaction',
    createdCount: 2,
    skippedCount: 1,
    totalCount: 3,
    errorsCount: 1,
    errors: [
      { rowNumber: 3, errorCode: 'InvalidDate', errorMessage: 'Invalid date' },
    ],
    unmappedColumns: [],
    unmappedColumnsCount: 0,
  },
};

/**
 * Creates a subscriber with an isolated recognition queue and importing user.
 */
function createSubscriber() {
  const getTenantJobPayload = jest.fn().mockResolvedValue({
    organizationId: 'workspace',
    userId: 42,
  });
  const add = jest.fn();
  const subscriber = new TriggerRecognizedTransactionsSubscriber(
    { getTenantJobPayload } as unknown as TenancyContext,
    { add } as unknown as Queue,
  );
  return { subscriber, add, getTenantJobPayload };
}

describe('Bank rule recognition after a file import', () => {
  it('queues one job for the imported batch and user when some rows failed', async () => {
    const { subscriber, add } = createSubscriber();

    await subscriber.triggerRecognizeTransactionsOnImportCommitted(bankImport);

    expect(add).toHaveBeenCalledTimes(1);
    expect(add).toHaveBeenCalledWith(
      RecognizeUncategorizedTransactionsJob,
      {
        organizationId: 'workspace',
        userId: 42,
        transactionsCriteria: { batch: 'statement-batch' },
      },
      expect.any(Object),
    );
  });

  it.each([
    {
      reason: 'another resource',
      event: { meta: { ...bankImport.meta, resource: 'Item' } },
    },
    {
      reason: 'no created rows',
      event: { meta: { ...bankImport.meta, createdCount: 0 } },
    },
    { reason: 'a missing batch', event: { params: {} } },
    { reason: 'a blank batch', event: { params: { batch: '   ' } } },
    { reason: 'a non-string batch', event: { params: { batch: 42 } } },
  ])('skips recognition for $reason', async ({ event }) => {
    const { subscriber, add, getTenantJobPayload } = createSubscriber();

    await subscriber.triggerRecognizeTransactionsOnImportCommitted({
      ...bankImport,
      ...event,
    });

    expect(getTenantJobPayload).not.toHaveBeenCalled();
    expect(add).not.toHaveBeenCalled();
  });
});
