import { OnEvent } from '@nestjs/event-emitter';
import { events } from '@/common/events/events';
import { CommandTaxRatesValidators } from '../commands/CommandTaxRatesValidator.service';
import { Injectable } from '@nestjs/common';
import { IBillCreatingPayload } from '@/modules/Bills/Bills.types';
import { IBillEditingPayload } from '@/modules/Bills/Bills.types';

@Injectable()
export class BillTaxRateValidateSubscriber {
  constructor(
    private readonly taxRateDTOValidator: CommandTaxRatesValidators,
  ) {}

  /**
   * Validate bill entries tax rate code existance when creating.
   * @param {IBillCreatingPayload}
   */
  @OnEvent(events.bill.onCreating, { suppressErrors: false })
  async validateBillEntriesTaxCodeExistanceOnCreating({
    billDTO,
    trx,
  }: IBillCreatingPayload) {
    await this.taxRateDTOValidator.validateItemEntriesTaxCode(
      billDTO.entries,
      trx,
    );
  }

  /**
   * Validate the tax rate id existance when creating.
   * @param {IBillCreatingPayload}
   */
  @OnEvent(events.bill.onCreating, { suppressErrors: false })
  async validateBillEntriesTaxIdExistanceOnCreating({
    billDTO,
    trx,
  }: IBillCreatingPayload) {
    await this.taxRateDTOValidator.validateItemEntriesTaxCodeId(
      billDTO.entries,
      trx,
    );
  }

  /**
   * Validate bill entries tax rate code existance when editing.
   * @param {IBillEditingPayload}
   */
  @OnEvent(events.bill.onEditing, { suppressErrors: false })
  async validateBillEntriesTaxCodeExistanceOnEditing({
    billDTO,
    trx,
  }: IBillEditingPayload) {
    await this.taxRateDTOValidator.validateItemEntriesTaxCode(
      billDTO.entries,
      trx,
    );
  }

  /**
   * Validates the bill entries tax rate id existance when editing.
   * @param {ISaleInvoiceEditingPayload} payload -
   */
  @OnEvent(events.bill.onEditing, { suppressErrors: false })
  async validateBillEntriesTaxIdExistanceOnEditing({
    billDTO,
    trx,
  }: IBillEditingPayload) {
    await this.taxRateDTOValidator.validateItemEntriesTaxCodeId(
      billDTO.entries,
      trx,
    );
  }
}
