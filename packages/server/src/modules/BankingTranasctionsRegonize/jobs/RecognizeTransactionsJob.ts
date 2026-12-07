import { Job } from 'bullmq';
import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Scope } from '@nestjs/common';
import { ClsService, UseCls } from 'nestjs-cls';
import { UnitOfWork } from '@/modules/Tenancy/TenancyDB/UnitOfWork.service';
import { IsolationLevel } from '@/modules/Tenancy/TenancyDB/TransactionsHooks';
import { RecognizeTranasctionsService } from '../commands/RecognizeTranasctions.service';
import { RevertRecognizedTransactionsService } from '../commands/RevertRecognizedTransactions.service';
import {
  RecognizeUncategorizedTransactionsJobPayload,
  RecognizeUncategorizedTransactionsQueue,
} from '../_types';

@Processor({
  name: RecognizeUncategorizedTransactionsQueue,
  scope: Scope.REQUEST,
})
export class RegonizeTransactionsPrcessor extends WorkerHost {
  /**
   * @param {RecognizeTranasctionsService} recognizeTranasctionsService -
   * @param {RevertRecognizedTransactionsService} revertRecognizedTransactionsService -
   * @param {ClsService} clsService -
   */
  constructor(
    private readonly recognizeTranasctionsService: RecognizeTranasctionsService,
    private readonly revertRecognizedTransactionsService: RevertRecognizedTransactionsService,
    private readonly clsService: ClsService,
    private readonly uow: UnitOfWork,
  ) {
    super();
  }

  /**
   * Triggers sending invoice mail.
   */
  @UseCls()
  async process(job: Job<RecognizeUncategorizedTransactionsJobPayload>) {
    const { ruleId, transactionsCriteria, shouldRevert } = job.data;

    this.clsService.set('organizationId', job.data.organizationId);
    this.clsService.set('userId', job.data.userId);

    if (shouldRevert) {
      return this.uow.withTransaction(
        async (trx) => {
          await this.revertRecognizedTransactionsService.revertRecognizedTransactions(
            ruleId,
            transactionsCriteria,
            trx,
          );
          await this.recognizeTranasctionsService.recognizeTransactions(
            ruleId,
            transactionsCriteria,
            trx,
          );
        },
        undefined,
        IsolationLevel.READ_COMMITTED,
      );
    }
    return this.recognizeTranasctionsService.recognizeTransactions(
      ruleId,
      transactionsCriteria,
    );
  }
}
