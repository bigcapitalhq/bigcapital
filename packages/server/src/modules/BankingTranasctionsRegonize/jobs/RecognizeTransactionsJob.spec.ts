import type { Job } from 'bullmq';
import { ClsServiceManager } from 'nestjs-cls';
import type { RecognizeUncategorizedTransactionsJobPayload } from '../_types';
import { RegonizeTransactionsPrcessor } from './RecognizeTransactionsJob';

describe('Bank transaction recognition context', () => {
  const cls = ClsServiceManager.getClsService();

  it.each([
    {
      source: 'Plaid import',
      data: { transactionsCriteria: { batch: 'batch' } },
      actor: undefined,
    },
    { source: 'rule edit', data: { ruleId: 6, userId: 19 }, actor: 19 },
  ])(
    'uses the $source job identity without inheriting a caller',
    async ({ data, actor }) => {
      const recognizeTransactions = jest.fn(async () => {
        expect(cls.get('organizationId')).toBe('secondary');
        expect(cls.get('userId')).toBe(actor);
      });
      const worker = new RegonizeTransactionsPrcessor(
        { recognizeTransactions } as any,
        {} as any,
        cls,
        {} as any,
      );
      const job = {
        data: { organizationId: 'secondary', ...data },
      } as Job<RecognizeUncategorizedTransactionsJobPayload>;

      await cls.run(() => {
        cls.set('organizationId', 'primary');
        cls.set('userId', 42);
        return worker.process(job);
      });
      expect(recognizeTransactions).toHaveBeenCalledTimes(1);
    },
  );
});
