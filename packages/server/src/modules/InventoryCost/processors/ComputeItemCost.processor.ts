import { EventEmitter2 } from '@nestjs/event-emitter';
import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Scope } from '@nestjs/common';
import { Job } from 'bullmq';
import { ClsService, UseCls } from 'nestjs-cls';
import * as moment from 'moment';
import { InventoryComputeCostService } from '../commands/InventoryComputeCost.service';
import { events } from '@/common/events/events';
import {
  ComputeItemCostJobPayload,
  ComputeItemCostQueue,
  IComputeItemCostJobCompletedPayload,
} from '../types/InventoryCost.types';

@Processor({
  name: ComputeItemCostQueue,
  scope: Scope.REQUEST,
})
export class ComputeItemCostProcessor extends WorkerHost {
  /**
   * @param {InventoryComputeCostService} inventoryComputeCostService -
   * @param {ClsService} clsService -
   * @param {EventEmitter2} eventEmitter -
   */
  constructor(
    private readonly inventoryComputeCostService: InventoryComputeCostService,
    private readonly clsService: ClsService,
    private readonly eventEmitter: EventEmitter2,
  ) {
    super();
  }

  /**
   * Runs the calculation and announces completion in the job's own workspace.
   * @param {Job<ComputeItemCostJobPayload>} job - The job to process
   */
  @UseCls({ runOptions: { ifNested: 'override' } })
  async process(job: Job<ComputeItemCostJobPayload>) {
    const { itemId, startingDate, organizationId, userId } = job.data;

    // Parse startingDate using moment to handle both Date and string formats
    const startingDateObj = moment(startingDate).toDate();

    console.log(`[info] Compute item cost for item ${itemId} started`, {
      payload: job.data,
      jobId: job.id,
    });
    this.clsService.set('organizationId', organizationId);
    this.clsService.set('userId', userId);

    try {
      await this.inventoryComputeCostService.computeItemCost(
        startingDateObj,
        itemId,
      );
      // Emit job completed event
      await this.eventEmitter.emitAsync(
        events.inventory.onComputeItemCostJobCompleted,
        {
          startingDate: startingDateObj,
          itemId,
          organizationId,
          userId,
        } satisfies IComputeItemCostJobCompletedPayload,
      );
      console.log(
        `[info] Compute item cost for item ${itemId} completed successfully`,
      );
    } catch (error) {
      console.error(
        `[error] Error computing item cost for item ${itemId}:`,
        error,
      );
      console.error(
        'Error stack:',
        error instanceof Error ? error.stack : 'No stack trace',
      );
      // Reset cost_compute_running when job fails so it does not stay true indefinitely
      try {
        await this.inventoryComputeCostService.markItemsCostComputeRunning(
          false,
        );
      } catch (markError) {
        console.error(
          '[error] Failed to mark cost compute as not running:',
          markError,
        );
      }
      throw error;
    }
  }
}
