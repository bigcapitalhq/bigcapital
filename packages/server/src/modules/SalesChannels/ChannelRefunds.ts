import type { Ability } from '@casl/ability';
import { ConflictException } from '@nestjs/common';
import { bignumber } from 'mathjs';
import { CreditNoteAction } from '../CreditNotes/types/CreditNotes.types';
import { AbilitySubject } from '../Roles/Roles.types';
import {
  fingerprint,
  type ChannelRefund,
  type OrderSnapshot,
} from './ChannelOrderPreview';
import { currencyDecimals, ledgerDecimals } from './ChannelMoney';
import type { ChannelRules } from './ChannelConnector';
import { validChannelExternalId } from './ChannelIdentifiers';
import type { SalesChannelRefund } from './models/SalesChannelRefund';

type RefundClaim = Pick<SalesChannelRefund, 'refundId' | 'creditHash'>;

/**
 * Checks native amounts alongside permanent claims, even after a document is removed.
 */
export function matchesRefundDocuments(
  claim: SalesChannelRefund,
  amount: number,
): boolean {
  const { creditNote, refundPayment, refundPaymentId } = claim;
  return (
    !!creditNote &&
    creditNote.amount === amount &&
    creditNote.invoicesAmount === 0 &&
    creditNote.refundedAmount === (refundPaymentId ? amount : 0) &&
    (!refundPaymentId ||
      (!!refundPayment &&
        refundPayment.amount === amount &&
        refundPayment.creditNoteId === claim.creditNoteId))
  );
}

/**
 * Requires the same permissions as creating the native credit and its payment.
 */
export function canRefund(ability: Ability): boolean {
  return (
    ability.can(CreditNoteAction.Create, AbilitySubject.CreditNote) &&
    ability.can(CreditNoteAction.Refund, AbilitySubject.CreditNote)
  );
}

/**
 * A later confirmation of payment must not change the identity of the credit.
 */
export function creditHash(refund: ChannelRefund) {
  return fingerprint(refund.id, refund.date, refund.amount, refund.lines);
}

/**
 * Checks the complete refund history before creating any new financial document.
 */
export function validateRefunds(
  order: OrderSnapshot,
  claims: RefundClaim[],
  rules: ChannelRules,
) {
  const refunds = order.refunds ?? [];
  const ids = new Set<string>();
  const precision = Math.min(currencyDecimals(order.currency), ledgerDecimals);
  const remaining = order.lines.map(
    /**
     * Cap each net and tax allocation independently at the original sale.
     */
    (line) => ({ amount: bignumber(line.amount), tax: bignumber(line.tax) }),
  );
  let total = bignumber(0);
  for (const refund of refunds) {
    if (
      !validChannelExternalId(refund.id, rules.refundKey) ||
      ids.has(refund.id) ||
      refund.amount <= 0 ||
      !Number.isFinite(refund.amount) ||
      refund.date < order.date
    ) {
      throw new ConflictException('Check the refund IDs, amounts and dates.');
    }
    ids.add(refund.id);
    let allocated = bignumber(0);
    for (const line of refund.lines) {
      const available = remaining[line.lineIndex];
      if (
        !available ||
        line.amount < 0 ||
        line.tax < 0 ||
        bignumber(line.amount).decimalPlaces() > precision ||
        bignumber(line.tax).decimalPlaces() > precision ||
        available.amount.lt(line.amount) ||
        available.tax.lt(line.tax)
      ) {
        throw new ConflictException(
          'Refunds exceed the original sale line or tax.',
        );
      }
      available.amount = available.amount.minus(line.amount);
      available.tax = available.tax.minus(line.tax);
      allocated = allocated.plus(line.amount).plus(line.tax);
    }
    if (!allocated.eq(refund.amount))
      throw new ConflictException('Review the allocation of this refund.');
    total = total.plus(refund.amount);
  }
  if (!total.eq(order.refundTotal) || total.gt(order.total)) {
    throw new ConflictException(
      'Check the total refunded against the original payment.',
    );
  }
  for (const claim of claims) {
    const refund = refunds.find(
      /**
       * Require the original credit to remain present in the provider history.
       */
      (entry) => entry.id === claim.refundId,
    );
    if (!refund || creditHash(refund) !== claim.creditHash)
      throw new ConflictException(
        'A previously credited refund changed or disappeared. Review the linked credit note.',
      );
  }
}
