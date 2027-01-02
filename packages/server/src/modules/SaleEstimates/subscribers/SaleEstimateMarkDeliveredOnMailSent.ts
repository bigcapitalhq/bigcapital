import { Injectable } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { events } from '@/common/events/events';
import { ServiceError } from '@/modules/Items/ServiceError';
import { DeliverSaleEstimateService } from '../commands/DeliverSaleEstimate.service';
import { ERRORS } from '../constants';
import type { ISaleEstimateMailEvent } from '../types/SaleEstimates.types';

@Injectable()
export class SaleEstimateMarkDeliveredOnMailSentSubscriber {
  /** Uses the same locked delivery operation as manual delivery. */
  constructor(
    private readonly deliverEstimateService: DeliverSaleEstimateService,
  ) {}

  /** Marks a draft delivered after a successful email and preserves the original delivery on resend. */
  @OnEvent(events.saleEstimate.onMailSent, { suppressErrors: false })
  async markEstimateDelivered({
    saleEstimateId,
  }: ISaleEstimateMailEvent): Promise<void> {
    try {
      await this.deliverEstimateService.deliverSaleEstimate(saleEstimateId);
    } catch (error) {
      if (
        error instanceof ServiceError &&
        error.errorType === ERRORS.SALE_ESTIMATE_ALREADY_DELIVERED
      ) {
        return;
      }
      throw error;
    }
  }
}
