import { Injectable } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import { events } from '@/common/events/events';
import { runAfterTransaction } from '@/modules/Tenancy/TenancyDB/TransactionsHooks';
import { IPlaidTransactionsSyncedEventPayload } from '../types/BankingPlaid.types';
import {
  RecognizeUncategorizedTransactionsJob,
  RecognizeUncategorizedTransactionsJobPayload,
  RecognizeUncategorizedTransactionsQueue,
} from '@/modules/BankingTranasctionsRegonize/_types';
import { TenancyContext } from '@/modules/Tenancy/TenancyContext.service';

@Injectable()
export class RecognizeSyncedBankTranasctionsSubscriber {
  constructor(
    private readonly tenancyContext: TenancyContext,

    @InjectQueue(RecognizeUncategorizedTransactionsQueue)
    private readonly recognizeTransactionsQueue: Queue,
  ) {}

  /**
   * Captures the workspace ID while the Plaid import context is active and
   * queues bank rule recognition as the system after the import commits.
   * A rollback skips recognition.
   *
   * @param payload - The imported batch and its database transaction.
   * @throws If the import context has no organization ID.
   */
  @OnEvent(events.plaid.onTransactionsSynced, { suppressErrors: false })
  public async handleRecognizeSyncedBankTransactions({
    batch,
    trx,
  }: IPlaidTransactionsSyncedEventPayload) {
    const payload: RecognizeUncategorizedTransactionsJobPayload = {
      organizationId: this.tenancyContext.getOrganizationId(),
      transactionsCriteria: { batch },
    };

    runAfterTransaction(trx, async () => {
      await this.recognizeTransactionsQueue.add(
        RecognizeUncategorizedTransactionsJob,
        payload,
      );
    });
  }
}
