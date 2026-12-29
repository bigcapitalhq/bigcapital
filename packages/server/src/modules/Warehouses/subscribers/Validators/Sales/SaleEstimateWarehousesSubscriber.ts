import { WarehousesDTOValidators } from '../../../Integrations/WarehousesDTOValidators';
import { OnEvent } from '@nestjs/event-emitter';
import { Injectable } from '@nestjs/common';
import { events } from '@/common/events/events';
import { ISaleEstimateEditingPayload } from '@/modules/SaleEstimates/types/SaleEstimates.types';
import { ISaleEstimateCreatingPayload } from '@/modules/SaleEstimates/types/SaleEstimates.types';

@Injectable()
export class SaleEstimateWarehousesValidateSubscriber {
  constructor(
    private readonly warehouseDTOValidator: WarehousesDTOValidators,
  ) {}

  /**
   * Checks the warehouse assignments before creating an estimate.
   * @param {ISaleEstimateCreatingPayload}
   */
  @OnEvent(events.saleEstimate.onCreating, { suppressErrors: false })
  async validateSaleEstimateWarehouseExistanceOnCreating({
    estimateDTO,
    trx,
  }: ISaleEstimateCreatingPayload) {
    await this.warehouseDTOValidator.validateDTOWarehouseWhenActive(
      estimateDTO,
      trx,
    );
  }

  /**
   * Checks the warehouse assignments before editing an estimate.
   * @param {ISaleEstimateEditingPayload}
   */
  @OnEvent(events.saleEstimate.onEditing, { suppressErrors: false })
  async validateSaleEstimateWarehouseExistanceOnEditing({
    estimateDTO,
    trx,
  }: ISaleEstimateEditingPayload) {
    await this.warehouseDTOValidator.validateDTOWarehouseWhenActive(
      estimateDTO,
      trx,
    );
  }
}
