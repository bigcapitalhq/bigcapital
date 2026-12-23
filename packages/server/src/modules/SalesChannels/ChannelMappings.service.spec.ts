import { shopifyRules } from '@/modules/EE/SalesChannels/Shopify/ShopifyRules';
import { wooCommerceRules } from '@/modules/EE/SalesChannels/WooCommerce/WooCommerceRules';
import type { Knex } from 'knex';
import { Features } from '@/common/types/Features';
import { Account } from '../Accounts/models/Account.model';
import { Contact } from '../Contacts/models/Contact';
import { TaxRateModel } from '../TaxRates/models/TaxRate.model';
import { ChannelMappingsService } from './ChannelMappings.service';
import type { ChannelMappingsDto } from './SalesChannel.dto';

const shopify: ChannelMappingsDto = {
  version: 3,
  customerId: 1,
  salesAccountId: 2,
  shippingAccountId: 2,
  feeAccountId: 2,
  gateways: [{ method: 'shopify_payments', clearingAccountId: 3 }],
  taxes: [{ rateId: 's' + 'a'.repeat(32), taxRateId: 4 }],
  confirmNonInventory: true,
};
const woo: ChannelMappingsDto = {
  ...shopify,
  gateways: [{ method: 'cod', clearingAccountId: 3 }],
  taxes: [{ rateId: '8', taxRateId: 4 }],
};

/** Supplies active tenant entities with a configurable clearing account type. */
function setup(accountType: 'cash' | 'bank') {
  const db = {} as Knex;
  const service = new ChannelMappingsService(
    {
      getTenantMetadata: jest.fn().mockResolvedValue({ baseCurrency: 'USD' }),
    } as never,
    {
      accessible: jest.fn(
        /** Only tax support is enabled in this workspace. */
        (feature: Features) => feature === Features.SALES_TAX,
      ),
    } as never,
  );
  jest.spyOn(Contact, 'query').mockReturnValue({
    where: jest.fn().mockReturnThis(),
    select: jest.fn().mockReturnThis(),
    first: jest.fn().mockResolvedValue({ id: 1 }),
  } as never);
  jest.spyOn(Account, 'query').mockReturnValue({
    whereIn: jest.fn().mockReturnThis(),
    where: jest.fn().mockReturnThis(),
    select: jest.fn().mockResolvedValue([
      { id: 2, accountType: 'income' },
      { id: 3, accountType },
    ]),
  } as never);
  jest.spyOn(TaxRateModel, 'query').mockReturnValue({
    whereIn: jest.fn().mockReturnThis(),
    where: jest.fn().mockReturnThis(),
    whereNull: jest.fn().mockReturnThis(),
    select: jest.fn().mockResolvedValue([{ id: 4, rate: 10 }]),
  } as never);
  return { db, service };
}

afterEach(
  /** Restores native model queries after each mapping fixture. */
  () => {
    jest.restoreAllMocks();
  },
);

/** Limits Shopify to one bank account without changing the WooCommerce COD path. */
async function checkClearingAccounts() {
  const { db, service } = setup('cash');
  expect(
    (await service.resolve(db, woo, wooCommerceRules)).mappingIssues,
  ).toEqual([]);
  expect(
    (await service.resolve(db, shopify, shopifyRules)).mappingIssues,
  ).toContainEqual(expect.stringMatching(/bank accounts/));
  for (const gateways of [
    [],
    woo.gateways,
    [...woo.gateways, ...shopify.gateways],
  ]) {
    const result = await service.resolve(
      db,
      { ...shopify, gateways },
      shopifyRules,
    );
    expect(result.mappingIssues).toContainEqual(
      expect.stringMatching(/Shopify Payments/),
    );
  }
}

it(
  'requires one Shopify Payments clearing account and rejects COD and cash',
  checkClearingAccounts,
);

/** Applies the provider-specific tax key check when saving and rereading mappings. */
async function checkTaxKeys() {
  const { db, service } = setup('bank');
  const accepted = await service.resolve(db, shopify, shopifyRules);
  expect(accepted.mappingIssues).toEqual([]);
  expect(accepted.rates.get(4)).toBe(10);
  const numeric = await service.resolve(
    db,
    { ...shopify, taxes: woo.taxes },
    shopifyRules,
  );
  const opaque = await service.resolve(
    db,
    { ...woo, taxes: shopify.taxes },
    wooCommerceRules,
  );
  for (const result of [numeric, opaque])
    expect(result.mappingIssues).toContain(
      'Select a tax rate from the current sales channel.',
    );
}

it(
  'keeps the two source tax identities distinct even for the same native percentage',
  checkTaxKeys,
);
