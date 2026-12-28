import { UseCls } from 'nestjs-cls';
import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Scope } from '@nestjs/common';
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
  constructor(
    private readonly plaidFetchTransactionsService: PlaidUpdateTransactions,
    private readonly setupPlaidItemService: SetupPlaidItemTenantService,
    private readonly socketGateway: SocketGateway,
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
      async (tenantId) => {
        await this.plaidFetchTransactionsService.updateTransactions(
          plaidItemId,
        );
        this.socketGateway.emitNewTransactionsData(tenantId);
      },
    );
  }
}
