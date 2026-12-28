import type { Customer } from '../../Customers/models/Customer';
import {
  orderCustomer,
  type ChannelCustomer,
  type OrderSnapshot,
} from '../ChannelOrderPreview';

/**
 * Compare complete email addresses without changing the spelling saved on the contact.
 */
export function emailKey(email?: string) {
  return email?.trim().toLowerCase();
}

export interface Buyer extends ChannelCustomer {
  emails: Set<string>;
  orders: OrderSnapshot[];
}

/**
 * Consider all orders for a store account before creating a customer from a sparse order.
 */
export function groupBuyers(orders: OrderSnapshot[]): Buyer[] {
  const buyers = new Map<string, Buyer>();
  for (const order of orders) {
    const customer = order[orderCustomer];
    // Ignore orders with neither a store account nor a usable guest identity.
    if (!customer) continue;
    const { externalId, details } = customer;
    const email = emailKey(details?.email);
    if (!externalId && !email) continue;
    const key = externalId ? 'account:' + externalId : 'guest:' + email;
    let buyer = buyers.get(key);
    if (!buyer) {
      buyer = { externalId, emails: new Set(), orders: [] };
      buyers.set(key, buyer);
    }
    buyer.orders.push(order);
    if (email) buyer.emails.add(email);
    if (!buyer.details || (email && !buyer.details.email))
      buyer.details = details;
  }
  return [...buyers.values()];
}

/**
 * Reject ambiguous addresses and conflicting contacts for the same unlinked store account.
 */
export function emailMatch(
  buyer: Buyer,
  byEmail: Map<string, Customer | null>,
) {
  let match: Customer | undefined;
  for (const email of buyer.emails) {
    const candidate = byEmail.get(email);
    if (candidate === null || (candidate && match && candidate.id !== match.id))
      return null;
    if (candidate) match = candidate;
  }
  return match;
}
