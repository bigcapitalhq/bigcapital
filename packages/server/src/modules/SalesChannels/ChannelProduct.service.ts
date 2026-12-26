import { Injectable, Logger } from '@nestjs/common';
import { ContextIdFactory, ModuleRef } from '@nestjs/core';
import type { Knex } from 'knex';
import { ClsService } from 'nestjs-cls';
import { fn, ref } from 'objection';
import { ACCOUNT_TYPE } from '@/constants/accounts';
import { ItemAction } from '@/interfaces/Item';
import { Account } from '../Accounts/models/Account.model';
import { CreateItemService } from '../Items/CreateItem.service';
import { ERRORS } from '../Items/Items.constants';
import { Item } from '../Items/models/Item';
import { ServiceError } from '../Items/ServiceError';
import { AbilitySubject } from '../Roles/Roles.types';
import { getAbilityForRole } from '../Roles/TenantAbilities';
import { Setting } from '../Settings/models/Setting';
import { PreferencesAction } from '../Settings/Settings.types';
import { TenancyContext } from '../Tenancy/TenancyContext.service';
import { TenantUser } from '../Tenancy/TenancyModels/models/TenantUser.model';
import type { ChannelProduct } from './ChannelConnector';
import type { OrderSnapshot } from './ChannelOrderPreview';
import type { SalesChannel } from './models/SalesChannel';
import { SalesChannelProduct } from './models/SalesChannelProduct';

type Match = Pick<Item, 'id' | 'code' | 'name'>;

/** Keep one product per store ID from eligible orders, preferring prices in the base currency. */
function eligibleProducts(
  orders: OrderSnapshot[],
  products: ChannelProduct[],
  baseCurrency: string,
) {
  const currencies = new Map<string, string>();
  for (const order of orders) currencies.set(order.orderId, order.currency);
  const unique = new Map<string, ChannelProduct>();
  for (const product of products) {
    const currency = currencies.get(product.orderId);
    if (
      !currency ||
      !product.name ||
      product.name.length > 255 ||
      product.sku.length > 255 ||
      // Never truncate or rewrite a product identity to fit a three-byte UTF-8 item column.
      /[\u{10000}-\u{10ffff}]/u.test(product.name + product.sku)
    )
      continue;
    // Never treat a foreign order price as a local amount.
    if (!unique.has(product.productId) || currency === baseCurrency)
      unique.set(
        product.productId,
        currency === baseCurrency
          ? product
          : { ...product, sellPrice: undefined },
      );
  }
  return [...unique.values()];
}

/** Index full names and codes, retaining ambiguous keys so they never create duplicates. */
class ItemMatches {
  private readonly codes = new Map<string, Match | null>();
  private readonly names = new Map<string, Match | null>();

  /** Include newly created items immediately when matching later lines in this batch. */
  add(item: Match) {
    const code = item.code?.trim();
    const name = item.name?.trim().toLowerCase();
    if (code) this.codes.set(code, this.codes.has(code) ? null : item);
    if (name) this.names.set(name, this.names.has(name) ? null : item);
  }

  /** Prefer a unique SKU and allow a full-name match only without conflicting codes. */
  find({ sku, name }: ChannelProduct) {
    if (sku && this.codes.has(sku)) return this.codes.get(sku);
    const byName = this.names.get(name.toLowerCase());
    if (byName && sku && byName.code?.trim() && byName.code.trim() !== sku)
      return undefined;
    return byName;
  }

  /** Keep distinct SKUs with the same product name separate in Bigcapital's unique names. */
  newName({ name, sku }: ChannelProduct) {
    if (!this.names.has(name.toLowerCase())) return name;
    const qualified = name + ' (' + sku + ')';
    if (qualified.length <= 255 && !this.names.has(qualified.toLowerCase()))
      return qualified;
  }
}

@Injectable()
export class ChannelProductService {
  private readonly logger = new Logger(ChannelProductService.name);

  /** Resolve the native request-scoped item command only for an authorized import. */
  constructor(
    private readonly tenancy: TenancyContext,
    private readonly cls: ClsService,
    private readonly modules: ModuleRef,
  ) {}

  /** Use the shared item preference to serialize concurrent imports from different stores. */
  async lockItemSettings(trx: Knex.Transaction) {
    const preference = await Setting.query(trx)
      .select('value')
      .findOne({ group: 'items', key: 'preferred_sell_account' })
      .forUpdate()
      .castTo<{ value: string }>();
    return Number(preference?.value) || undefined;
  }

  /** Prefer the store's sales mapping, then the organization's default product income account. */
  private async incomeAccount(
    trx: Knex.Transaction,
    currency: string,
    mapped?: number,
    preferred?: number,
  ) {
    const accounts = await Account.query(trx)
      .select('id', 'slug')
      .where({ active: true, currencyCode: currency })
      .whereIn('accountType', [ACCOUNT_TYPE.INCOME, ACCOUNT_TYPE.OTHER_INCOME])
      .where(
        /** Only consider configured accounts and the predefined product income account. */
        (query) =>
          query
            .whereIn('id', [mapped, preferred].filter(Boolean))
            .orWhere('slug', 'sales-of-product-income'),
      );
    for (const id of [mapped, preferred]) {
      if (
        accounts.some(
          /** Skip removed or deactivated mappings. */
          (account) => account.id === id,
        )
      )
        return id;
    }
    return accounts[0]?.id;
  }

  /** Load matching items in one read, including inactive items and existing inventory. */
  private async candidates(trx: Knex.Transaction, products: ChannelProduct[]) {
    const names = new Set<string>();
    const codes = new Set<string>();
    for (const { name, sku } of products) {
      names.add(name.toLowerCase());
      if (sku) {
        codes.add(sku);
        names.add((name + ' (' + sku + ')').toLowerCase());
      }
    }
    const trimPattern = '^[[:space:]]+|[[:space:]]+$';
    // Keep expression bindings separate from the values Knex binds for each IN list.
    const normalized = Item.query(trx)
      .select(
        'id',
        'code',
        'name',
        fn
          .lower(fn('REGEXP_REPLACE', ref('name'), trimPattern, ''))
          .as('matchName'),
        fn('REGEXP_REPLACE', ref('code'), trimPattern, '').as('matchSku'),
      )
      .as('candidates');
    const items = await Item.query(trx)
      .from(normalized)
      .select('id', 'code', 'name')
      .whereIn('matchName', [...names])
      .orWhereIn('matchSku', [...codes]);
    const matches = new ItemMatches();
    for (const item of items) matches.add(item);
    return matches;
  }

  /** Match or create each eligible product once inside the transaction that advances order sync. */
  async save(
    trx: Knex.Transaction,
    store: SalesChannel,
    orders: OrderSnapshot[],
    products: ChannelProduct[],
    mappedAccount?: number,
    preferredAccount?: number,
  ) {
    const actor = store.productTrackingBy;
    if (!actor || !orders.length) return;
    const user = await TenantUser.query(trx)
      .findOne({ systemUserId: actor, active: true })
      .withGraphFetched('role.permissions');
    if (!user?.role) return;
    const ability = getAbilityForRole(user.role);
    if (
      !ability.can(PreferencesAction.Mutate, AbilitySubject.Preferences) ||
      !ability.can(ItemAction.CREATE, AbilitySubject.Item)
    )
      return;

    const { baseCurrency } = await this.tenancy.getTenantMetadata();
    const eligible = eligibleProducts(orders, products, baseCurrency);
    if (!eligible.length) return;
    await this.cls.run(
      /** Attribute native item events to the user who authorized the import, including in worker jobs. */
      async () => {
        this.cls.set('userId', actor);
        if (!(await this.tenancy.getSystemUser())?.active) return;
        // Item-created subscribers also use tenant-bound models for auditing and webhooks.
        await this.cls.resolveProxyProviders();
        const sellAccountId = await this.incomeAccount(
          trx,
          baseCurrency,
          mappedAccount,
          preferredAccount,
        );
        await this.linkItems(trx, store.id, eligible, sellAccountId);
      },
    );
  }

  /** Link existing items without editing them and create only the unmatched products. */
  private async linkItems(
    trx: Knex.Transaction,
    channelId: number,
    products: ChannelProduct[],
    sellAccountId?: number,
  ) {
    const creator = await this.modules.resolve(
      CreateItemService,
      ContextIdFactory.create(),
      { strict: false },
    );
    const matches = await this.candidates(trx, products);
    for (const product of products) {
      const match = matches.find(product);
      if (match === null) continue;
      let itemId = match?.id;
      if (!itemId) {
        const name = matches.newName(product);
        if (!name || !sellAccountId) {
          this.logger.warn(
            'Check item names and the sales income account before syncing products again.',
          );
          continue;
        }
        const code = product.sku || null;
        try {
          itemId = await creator.createItem(
            {
              name,
              code,
              type: 'non-inventory',
              sellable: true,
              purchasable: false,
              sellAccountId,
              sellPrice: product.sellPrice,
              sellDescription: product.sellDescription,
            },
            trx,
          );
        } catch (error) {
          // Native validation can find an accent-insensitive collision before writing the item.
          if (
            !(error instanceof ServiceError) ||
            error.errorType !== ERRORS.ITEM_NAME_EXISTS
          )
            throw error;
          this.logger.warn(
            'Skipped a product whose name conflicts with an existing item.',
          );
          continue;
        }
        matches.add({ id: itemId, name, code });
      }
      await SalesChannelProduct.query(trx).insert({
        channelId,
        productId: product.productId,
        itemId,
      });
    }
  }
}
