import { UseCls } from 'nestjs-cls';
import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Scope } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { trackWorkflow } from '@/modules/EventsTracker/workflow-events';
import { Job } from 'bullmq';
import {
  PlaidFetchTransitonsEventPayload,
  UpdateBankingPlaidTransitionsQueueJob,
} from '../types/BankingPlaid.types';
import { PlaidUpdateTransactions } from '../command/PlaidUpdateTransactions';
import { SetupPlaidItemTenantService } from '../command/SetupPlaidItemTenant.service';
import { SocketGateway } from '../../Socket/Socket.gateway';

@Processor({
  name: UpdateBankingPlaidTransitionsQueueJob,
  scope: Scope.REQUEST,
})
export class PlaidFetchTransactionsProcessor extends WorkerHost {
  /** Keep sync notifications and analytics bound to the verified owner of the Plaid item. */
  constructor(
    private readonly plaidFetchTransactionsService: PlaidUpdateTransactions,
    private readonly setupPlaidItemService: SetupPlaidItemTenantService,
    private readonly socketGateway: SocketGateway,
    private readonly eventEmitter: EventEmitter2,
  ) {
    super();
  }

  /**
   * Notifies the item's workspace only after the import succeeds.
   */
  @UseCls()
  async process(job: Job<PlaidFetchTransitonsEventPayload>): Promise<void> {
    const { plaidItemId } = job.data;

    await this.setupPlaidItemService.setupPlaidTenant(
      plaidItemId,
      /** Report the final outcome of the whole item sync, excluding skipped items and intermediate retries. */
      async (tenantId) => {
        try {
          const counts =
            await this.plaidFetchTransactionsService.updateTransactions(
              plaidItemId,
            );
          if (counts) {
            const { addedCount, modifiedCount, removedCount } = counts;
            trackWorkflow(this.eventEmitter, 'Bank sync completed', {
              tenantId,
              properties: {
                provider: 'plaid',
                addedCount,
                modifiedCount,
                removedCount,
              },
            });
          }
        } catch (error) {
          if (job.attemptsMade + 1 >= (job.opts?.attempts ?? 1)) {
            trackWorkflow(this.eventEmitter, 'Bank sync failed', {
              tenantId,
              properties: { provider: 'plaid' },
            });
          }
          throw error;
        }
        this.socketGateway.emitNewTransactionsData(tenantId);
      },
    );
  }
}
