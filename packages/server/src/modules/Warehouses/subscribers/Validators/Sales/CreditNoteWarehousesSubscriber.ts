import { Injectable } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { WarehousesDTOValidators } from '../../../Integrations/WarehousesDTOValidators';
import {
  ICreditNoteEditingPayload,
  ICreditNoteCreatingPayload,
} from '@/modules/CreditNotes/types/CreditNotes.types';
import { events } from '@/common/events/events';

@Injectable()
export class CreditNoteWarehousesValidateSubscriber {
  constructor(
    private readonly warehouseDTOValidator: WarehousesDTOValidators,
  ) {}

  /**
   * Checks the warehouse assignments before creating a credit note.
   * @param {ICreditNoteCreatingPayload}
   */
  @OnEvent(events.creditNote.onCreating, { suppressErrors: false })
  async validateCreditNoteWarehouseExistanceOnCreating({
    creditNoteDTO,
    trx,
  }: ICreditNoteCreatingPayload) {
    await this.warehouseDTOValidator.validateDTOWarehouseWhenActive(
      creditNoteDTO,
      trx,
    );
  }

  /**
   * Checks the warehouse assignments before editing a credit note.
   * @param {ICreditNoteEditingPayload}
   */
  @OnEvent(events.creditNote.onEditing, { suppressErrors: false })
  async validateCreditNoteWarehouseExistanceOnEditing({
    creditNoteEditDTO,
    trx,
  }: ICreditNoteEditingPayload) {
    await this.warehouseDTOValidator.validateDTOWarehouseWhenActive(
      creditNoteEditDTO,
      trx,
    );
  }
}
