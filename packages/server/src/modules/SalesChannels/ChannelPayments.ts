import type { Ability } from '@casl/ability';
import { ACCOUNT_TYPE } from '@/constants/accounts';
import { PaymentReceiveAction } from '../PaymentReceived/types/PaymentReceived.types';
import { AbilitySubject } from '../Roles/Roles.types';
import { SaleInvoiceAction } from '../SaleInvoices/SaleInvoice.types';
import type { ChannelPaymentKind, ChannelRules } from './ChannelConnector';

/**
 * Requires the same native creation permissions as an interactive invoice and payment.
 */
export function canPost(ability: Ability): boolean {
  return (
    ability.can(SaleInvoiceAction.Create, AbilitySubject.SaleInvoice) &&
    ability.can(PaymentReceiveAction.Create, AbilitySubject.PaymentReceive)
  );
}

/**
 * Restricts cash accounts to cash on delivery at both setup and approval.
 */
export function acceptsPaymentAccount(
  kind: ChannelPaymentKind,
  accountType: string,
): boolean {
  return (
    (kind === 'clearing' && accountType === ACCOUNT_TYPE.BANK) ||
    (kind === 'cashOnDelivery' &&
      (accountType === ACCOUNT_TYPE.BANK || accountType === ACCOUNT_TYPE.CASH))
  );
}

/**
 * Resolves the gateway's accounting treatment and uses the immutable channel and order
 * reference when a cash sale has no receipt ID.
 */
export function resolvePayment(
  order: { method: string; transactionId: string },
  invoiceReference: string,
  rules: ChannelRules,
): { kind: ChannelPaymentKind; reference: string } {
  const payment = rules.paymentMethods.get(order.method);
  return {
    kind: payment?.kind ?? 'unsupported',
    reference:
      payment?.kind === 'cashOnDelivery' && order.transactionId === ''
        ? invoiceReference + payment.referenceSuffix
        : order.transactionId,
  };
}
