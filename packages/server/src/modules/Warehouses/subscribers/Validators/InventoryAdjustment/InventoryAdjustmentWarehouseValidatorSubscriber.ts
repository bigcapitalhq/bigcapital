import { WarehousesDTOValidators } from '../../../Integrations/WarehousesDTOValidators';
import { OnEvent } from '@nestjs/event-emitter';
import { Injectable } from '@nestjs/common';
import {
  IInventoryAdjustmentCreatingPayload,
  IInventoryAdjustmentEditingPayload,
} from '@/modules/InventoryAdjutments/types/InventoryAdjustments.types';
import { events } from '@/common/events/events';

@Injectable()
export class InventoryAdjustmentWarehouseValidatorSubscriber {
  constructor(
    private readonly warehouseDTOValidator: WarehousesDTOValidators,
  ) {}

  /**
   * Checks the warehouse assignments before creating an inventory adjustment.
   * @param {IInventoryAdjustmentCreatingPayload}
   */
  @OnEvent(events.inventoryAdjustment.onQuickCreating, {
    suppressErrors: false,
  })
  async validateAdjustmentWarehouseExistanceOnCreating({
    quickAdjustmentDTO,
    trx,
  }: IInventoryAdjustmentCreatingPayload) {
    await this.warehouseDTOValidator.validateDTOWarehouseWhenActive(
      quickAdjustmentDTO,
      trx,
    );
  }

  /**
   * Checks the warehouse assignments before editing an inventory adjustment.
   * @param {IInventoryAdjustmentEditingPayload} payload
   */
  @OnEvent(events.inventoryAdjustment.onEditing, { suppressErrors: false })
  async validateAdjustmentWarehouseExistanceOnEditing({
    quickAdjustmentDTO,
    trx,
  }: IInventoryAdjustmentEditingPayload) {
    await this.warehouseDTOValidator.validateDTOWarehouseWhenActive(
      quickAdjustmentDTO,
      trx,
    );
  }
}
