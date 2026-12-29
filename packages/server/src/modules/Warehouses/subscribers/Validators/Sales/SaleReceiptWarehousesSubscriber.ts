import {
  ISaleReceiptCreatingPayload,
  ISaleReceiptEditingPayload,
} from '@/modules/SaleReceipts/types/SaleReceipts.types';
import { events } from '@/common/events/events';
import { WarehousesDTOValidators } from '../../../Integrations/WarehousesDTOValidators';
import { OnEvent } from '@nestjs/event-emitter';
import { Injectable } from '@nestjs/common';

@Injectable()
export class SaleReceiptWarehousesValidateSubscriber {
  constructor(
    private readonly warehousesDTOValidator: WarehousesDTOValidators,
  ) {}

  /**
   * Checks the warehouse assignments before creating a sales receipt.
   * @param {ISaleReceiptCreatingPayload}
   */
  @OnEvent(events.saleReceipt.onCreating, { suppressErrors: false })
  async validateSaleReceiptWarehouseExistanceOnCreating({
    saleReceiptDTO,
    trx,
  }: ISaleReceiptCreatingPayload) {
    await this.warehousesDTOValidator.validateDTOWarehouseWhenActive(
      saleReceiptDTO,
      trx,
    );
  }

  /**
   * Checks the warehouse assignments before editing a sales receipt.
   * @param {ISaleReceiptEditingPayload}
   */
  @OnEvent(events.saleReceipt.onEditing, { suppressErrors: false })
  async validateSaleReceiptWarehouseExistanceOnEditing({
    saleReceiptDTO,
    trx,
  }: ISaleReceiptEditingPayload) {
    await this.warehousesDTOValidator.validateDTOWarehouseWhenActive(
      saleReceiptDTO,
      trx,
    );
  }
}
