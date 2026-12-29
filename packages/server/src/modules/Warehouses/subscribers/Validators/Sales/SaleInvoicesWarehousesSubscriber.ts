import { WarehousesDTOValidators } from '../../../Integrations/WarehousesDTOValidators';
import { OnEvent } from '@nestjs/event-emitter';
import { Injectable } from '@nestjs/common';
import {
  ISaleInvoiceCreatingPaylaod,
  ISaleInvoiceEditingPayload,
} from '@/modules/SaleInvoices/SaleInvoice.types';
import { events } from '@/common/events/events';

@Injectable()
export class SaleInvoicesWarehousesValidateSubscriber {
  constructor(
    private readonly warehousesDTOValidator: WarehousesDTOValidators,
  ) {}

  /**
   * Checks the warehouse assignments before creating an invoice.
   * @param {ISaleInvoiceCreatingPaylaod}
   */
  @OnEvent(events.saleInvoice.onCreating, { suppressErrors: false })
  async validateSaleInvoiceWarehouseExistanceOnCreating({
    saleInvoiceDTO,
    trx,
  }: ISaleInvoiceCreatingPaylaod) {
    await this.warehousesDTOValidator.validateDTOWarehouseWhenActive(
      saleInvoiceDTO,
      trx,
    );
  }

  /**
   * Checks the warehouse assignments before editing an invoice.
   * @param {ISaleInvoiceEditingPayload}
   */
  @OnEvent(events.saleInvoice.onEditing, { suppressErrors: false })
  async validateSaleInvoiceWarehouseExistanceOnEditing({
    saleInvoiceDTO,
    trx,
  }: ISaleInvoiceEditingPayload) {
    await this.warehousesDTOValidator.validateDTOWarehouseWhenActive(
      saleInvoiceDTO,
      trx,
    );
  }
}
