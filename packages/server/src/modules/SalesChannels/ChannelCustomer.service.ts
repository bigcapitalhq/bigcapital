import { Injectable } from '@nestjs/common';
import { ContextIdFactory, ModuleRef } from '@nestjs/core';
import type { Knex } from 'knex';
import { fn, ref } from 'objection';
import { CreateCustomer } from '../Customers/commands/CreateCustomer.service';
import { Customer } from '../Customers/models/Customer';
import { AbilitySubject } from '../Roles/Roles.types';
import { Setting } from '../Settings/models/Setting';
import {
  orderCustomer,
  type ChannelCustomer,
  type OrderSnapshot,
} from './ChannelOrderPreview';
import { ChannelTrackingService } from './ChannelTracking.service';
import type { SalesChannel } from './models/SalesChannel';
import { SalesChannelCustomer } from './models/SalesChannelCustomer';

/**
 * Compare complete email addresses without changing the spelling saved on the contact.
 */
function emailKey(email?: string) {
  return email?.trim().toLowerCase();
}

interface Buyer extends ChannelCustomer {
  emails: Set<string>;
  orders: OrderSnapshot[];
}

/**
 * Consider all orders for a store account before creating a customer from a sparse order.
 */
function groupBuyers(orders: OrderSnapshot[]): Buyer[] {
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
function emailMatch(buyer: Buyer, byEmail: Map<string, Customer | null>) {
  let match: Customer | undefined;
  for (const email of buyer.emails) {
    const candidate = byEmail.get(email);
    if (candidate === null || (candidate && match && candidate.id !== match.id))
      return null;
    if (candidate) match = candidate;
  }
  return match;
}

@Injectable()
export class ChannelCustomerService {
  /**
   * Resolve the native customer command within the authorized import context.
   */
  constructor(
    private readonly tracking: ChannelTrackingService,
    private readonly modules: ModuleRef,
  ) {}

  /**
   * Serialize first-time matches across stores before the transaction's first consistent read.
   */
  async lockCustomerImports(trx: Knex.Transaction) {
    await Setting.query(trx)
      .select('id')
      .findOne({ group: 'organization', key: 'accounting_basis' })
      .forUpdate();
  }

  /**
   * Flag unposted matches that can no longer pass the locked customer check during approval.
   */
  async checkAvailability(
    db: Knex,
    orders: OrderSnapshot[],
    currencyCode: string,
  ) {
    const ids = new Set<number>();
    for (const order of orders) {
      if (order.customerId) ids.add(order.customerId);
    }
    if (!ids.size) return;
    const active = await Customer.query(db)
      .select('id')
      .findByIds([...ids])
      .where({ active: true, currencyCode });
    for (const customer of active) ids.delete(customer.id);
    for (const order of orders) {
      if (ids.has(order.customerId))
        order.issues.push(
          'The tracked customer is unavailable. Sync orders again and review the customer.',
        );
    }
  }

  /**
   * Attach only local customer IDs to the eligible orders being saved in this transaction.
   */
  async save(
    trx: Knex.Transaction,
    store: SalesChannel,
    orders: OrderSnapshot[],
  ) {
    const buyers = groupBuyers(orders);
    if (!buyers.length) return;
    await this.tracking.run(
      trx,
      store.customerTrackingBy,
      AbilitySubject.Customer,
      /**
       * Use the tenant's currency even when the source order requires currency review.
       */
      (currency) => this.linkCustomers(trx, store.id, buyers, currency),
    );
  }

  /**
   * Fetch only linked customers and email candidates, including inactive and ambiguous matches.
   */
  private async candidates(
    trx: Knex.Transaction,
    ids: number[],
    emails: string[],
  ) {
    const fields = [
      'id',
      'active',
      'currencyCode',
      'email',
      'billingAddressEmail',
    ];
    const pattern = '^[[:space:]]+|[[:space:]]+$';
    const normalized = Customer.query(trx)
      .select(
        ...fields,
        'contactService',
        fn
          .lower(fn('REGEXP_REPLACE', ref('email'), pattern, ''))
          .as('primaryEmail'),
        fn
          .lower(fn('REGEXP_REPLACE', ref('billingAddressEmail'), pattern, ''))
          .as('billingEmail'),
      )
      .as('candidates');
    return Customer.query(trx)
      .from(normalized)
      .select(fields)
      .where(
        /**
         * Keep all alternatives under the model's customer-only filter.
         */
        (query) =>
          query
            .whereIn('id', ids)
            .orWhereIn('primaryEmail', emails)
            .orWhereIn('billingEmail', emails),
      );
  }

  /**
   * Prefer the store's durable link, then a unique email, and never overwrite an existing contact.
   */
  private async linkCustomers(
    trx: Knex.Transaction,
    channelId: number,
    buyers: Buyer[],
    currencyCode: string,
  ) {
    const externalIds = new Set<string>();
    for (const buyer of buyers) {
      if (buyer.externalId) externalIds.add(buyer.externalId);
    }
    const links = await SalesChannelCustomer.query(trx)
      .select('externalId', 'customerId')
      .where({ channelId })
      .whereIn('externalId', [...externalIds]);
    const linked = new Map<string, number>();
    for (const link of links) linked.set(link.externalId, link.customerId);
    const emails = new Set<string>();
    for (const buyer of buyers) {
      if (linked.has(buyer.externalId)) continue;
      for (const email of buyer.emails) emails.add(email);
    }
    const byId = new Map<number, Customer>();
    const byEmail = new Map<string, Customer | null>();
    const candidates = await this.candidates(
      trx,
      [...linked.values()],
      [...emails],
    );
    for (const customer of candidates) {
      byId.set(customer.id, customer);
      for (const value of [customer.email, customer.billingAddressEmail]) {
        const key = emailKey(value);
        if (!key || byEmail.get(key)?.id === customer.id) continue;
        byEmail.set(key, byEmail.has(key) ? null : customer);
      }
    }
    const creator = await this.modules.resolve(
      CreateCustomer,
      ContextIdFactory.create(),
      { strict: false },
    );
    for (const buyer of buyers) {
      const { externalId, details } = buyer;
      const linkedId = linked.get(externalId);
      let customer = linkedId ? byId.get(linkedId) : emailMatch(buyer, byEmail);
      // Ambiguous emails and unavailable links must never create duplicates or redirect a sale.
      if (customer === null || (linkedId && !customer)) continue;
      if (!customer) {
        if (!details) continue;
        customer = await creator.createCustomer(
          { ...details, currencyCode },
          trx,
        );
        if (details.email) byEmail.set(emailKey(details.email), customer);
      }
      if (!customer.active || customer.currencyCode !== currencyCode) continue;
      if (externalId && !linkedId) {
        await SalesChannelCustomer.query(trx).insert({
          channelId,
          externalId,
          customerId: customer.id,
        });
      }
      for (const order of buyer.orders) order.customerId = customer.id;
    }
  }
}
