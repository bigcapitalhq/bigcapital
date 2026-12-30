import { OnEvent } from '@nestjs/event-emitter';
import { events } from '@/common/events/events';
import { WarehousesDTOValidators } from '../../../Integrations/WarehousesDTOValidators';
import { IBillEditingPayload } from '@/modules/Bills/Bills.types';
import { Injectable } from '@nestjs/common';
import { IBillCreatingPayload } from '@/modules/Bills/Bills.types';

@Injectable()
export class BillWarehousesValidateSubscriber {
  constructor(
    private readonly warehouseDTOValidator: WarehousesDTOValidators,
  ) {}

  /**
   * Checks the warehouse assignments before creating a bill.
   * @param {IBillCreatingPayload}
   */
  @OnEvent(events.bill.onCreating, { suppressErrors: false })
  async validateBillWarehouseExistanceOnCreating({
    billDTO,
    trx,
  }: IBillCreatingPayload) {
    await this.warehouseDTOValidator.validateDTOWarehouseWhenActive(
      billDTO,
      trx,
    );
  }

  /**
   * Checks the warehouse assignments before editing a bill.
   * @param {IBillEditingPayload}
   */
  @OnEvent(events.bill.onEditing, { suppressErrors: false })
  async validateSaleEstimateWarehouseExistanceOnEditing({
    billDTO,
    trx,
  }: IBillEditingPayload) {
    await this.warehouseDTOValidator.validateDTOWarehouseWhenActive(
      billDTO,
      trx,
    );
  }
}
