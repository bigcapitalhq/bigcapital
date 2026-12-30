import { OnEvent } from '@nestjs/event-emitter';
import { Injectable } from '@nestjs/common';
import { DeleteCustomerLinkedCreditNoteService } from '@/modules/CreditNotesApplyInvoice/commands/DeleteCustomerLinkedCreditNote.service';
import { events } from '@/common/events/events';
import { ICustomerDeletingPayload } from '@/modules/Customers/types/Customers.types';
import { ServiceError } from '@/modules/Items/ServiceError';
import { ERRORS as CUSTOMER_ERRORS } from '@/modules/Customers/constants';
import { ERRORS } from '../constants';

@Injectable()
export class DeleteCustomerLinkedCreditSubscriber {
  constructor(
    private readonly deleteCustomerLinkedCredit: DeleteCustomerLinkedCreditNoteService,
  ) {}

  /**
   * Rejects customer deletion when credit notes are still linked.
   * @param {ICustomerDeletingPayload} payload - The customer being deleted.
   */
  @OnEvent(events.customers.onDeleting, { suppressErrors: false })
  public async validateCustomerHasNoLinkedCreditsOnDeleting({
    customerId,
    trx,
  }: ICustomerDeletingPayload) {
    try {
      await this.deleteCustomerLinkedCredit.validateCustomerHasNoCreditTransaction(
        customerId,
        trx,
      );
    } catch (error) {
      if (
        error instanceof ServiceError &&
        error.errorType === ERRORS.CUSTOMER_HAS_LINKED_CREDIT_NOTES
      ) {
        throw new ServiceError(CUSTOMER_ERRORS.CUSTOMER_HAS_TRANSACTIONS);
      }
      throw error;
    }
  }
}
