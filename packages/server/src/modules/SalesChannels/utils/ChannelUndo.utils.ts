import type { Ability } from '@casl/ability';
import { CreditNoteAction } from '../../CreditNotes/types/CreditNotes.types';
import { PaymentReceiveAction } from '../../PaymentReceived/types/PaymentReceived.types';
import { AbilitySubject } from '../../Roles/Roles.types';
import { SaleInvoiceAction } from '../../SaleInvoices/SaleInvoice.types';
import type { RefundLink } from '../ChannelRefunds';
import type { SalesChannel } from '../models/SalesChannel';
import type { SalesChannelRecord } from '../models/SalesChannelRecord';
import type { SalesChannelRefund } from '../models/SalesChannelRefund';

/**
 * Require native deletion permissions only for the documents this order created.
 */
export function canUndoPosting(
  ability: Ability,
  claims: Pick<SalesChannelRefund, 'refundPaymentId'>[],
): boolean {
  if (
    !ability.can(SaleInvoiceAction.Delete, AbilitySubject.SaleInvoice) ||
    !ability.can(PaymentReceiveAction.Delete, AbilitySubject.PaymentReceive)
  )
    return false;
  if (!claims.length) return true;
  if (!ability.can(CreditNoteAction.Delete, AbilitySubject.CreditNote))
    return false;
  for (const claim of claims)
    if (
      claim.refundPaymentId &&
      !ability.can(CreditNoteAction.Refund, AbilitySubject.CreditNote)
    )
      return false;
  return true;
}

/**
 * Explain known blockers without running native deletion queries for each register row.
 */
export function undoAvailability(
  ability: Ability,
  store: SalesChannel,
  row: SalesChannelRecord,
  claims: RefundLink[],
  blockedReason?: string,
) {
  if (!canUndoPosting(ability, claims)) return {};
  if (store.status !== 'connected' || !store.credentials)
    return { undoBlockedReason: 'Connect or resume the store first.' };
  if (blockedReason) return { undoBlockedReason: blockedReason };
  if (!row.invoiceId || !row.paymentId || !row.paymentClaim)
    return {
      undoBlockedReason:
        'Review the original sale, invoice and payment before undoing this posting.',
    };
  return { canUndo: true };
}
