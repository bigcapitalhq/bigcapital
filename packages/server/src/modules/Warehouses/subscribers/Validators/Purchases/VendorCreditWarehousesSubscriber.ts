import { WarehousesDTOValidators } from '../../../Integrations/WarehousesDTOValidators';
import { OnEvent } from '@nestjs/event-emitter';
import { Injectable } from '@nestjs/common';
import { IVendorCreditEditingPayload } from '@/modules/VendorCredit/types/VendorCredit.types';
import { events } from '@/common/events/events';
import { IVendorCreditCreatingPayload } from '@/modules/VendorCredit/types/VendorCredit.types';

@Injectable()
export class VendorCreditWarehousesValidateSubscriber {
  constructor(
    private readonly warehouseDTOValidator: WarehousesDTOValidators,
  ) {}

  /**
   * Checks the warehouse assignments before creating a vendor credit.
   * @param {IVendorCreditCreatingPayload}
   */
  @OnEvent(events.vendorCredit.onCreating, { suppressErrors: false })
  async validateVendorCreditWarehouseExistanceOnCreating({
    vendorCreditCreateDTO,
    trx,
  }: IVendorCreditCreatingPayload) {
    await this.warehouseDTOValidator.validateDTOWarehouseWhenActive(
      vendorCreditCreateDTO,
      trx,
    );
  }

  /**
   * Checks the warehouse assignments before editing a vendor credit.
   * @param {IVendorCreditEditingPayload}
   */
  @OnEvent(events.vendorCredit.onEditing, { suppressErrors: false })
  async validateSaleEstimateWarehouseExistanceOnEditing({
    vendorCreditDTO,
    trx,
  }: IVendorCreditEditingPayload) {
    await this.warehouseDTOValidator.validateDTOWarehouseWhenActive(
      vendorCreditDTO,
      trx,
    );
  }
}
