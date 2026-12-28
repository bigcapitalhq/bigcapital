import { Ability } from '@casl/ability';
import type { Knex } from 'knex';
import { WooCommerceDefaultMappings } from './WooCommerceDefaultMappings.service';

const admin = new Ability([{ action: 'manage', subject: 'all' }]);
const sales = {
  id: 42,
  name: 'WooCommerce Sales Income',
  active: true,
  accountType: 'income',
  currencyCode: 'USD',
};
const shipping = { ...sales, id: 44, name: 'WooCommerce Shipping Income' };
const accountOptions = { ignoreUniqueName: false, ignoreAccountCode: true };

/**
 * Isolates each scenario with a fresh tenant model proxy and query builder.
 */
function tenantModel(methods: object) {
  const query = jest.fn().mockReturnValue({
    select: jest.fn().mockReturnThis(),
    ...methods,
  });
  return jest.fn().mockReturnValue({ query });
}

/**
 * Supplies the tenant's existing chart and captures every native creation command.
 */
function fixture() {
  const trx = {} as Knex.Transaction;
  const customers = { createCustomer: jest.fn().mockResolvedValue({ id: 1 }) };
  const accounts = {
    createAccount: jest
      .fn()
      .mockResolvedValueOnce({ id: 2 })
      .mockResolvedValueOnce({ id: 3 }),
  };
  const matches = jest.fn().mockResolvedValue([sales]);
  const buyers = jest.fn().mockResolvedValue([]);
  const accountModel = tenantModel({ whereIn: matches });
  const customerModel = tenantModel({
    where: jest.fn().mockReturnThis(),
    limit: buyers,
  });
  const lock = jest.fn().mockResolvedValue({ id: 1 });
  const settingModel = tenantModel({
    findOne: jest.fn().mockReturnThis(),
    forUpdate: lock,
  });
  const defaults = new WooCommerceDefaultMappings(
    customers as never,
    accounts as never,
    accountModel,
    customerModel,
    settingModel,
  );
  return { defaults, trx, customers, accounts, matches, buyers, lock };
}

/** Require the workspace lock before looking up or creating defaults. */
it('stops when the workspace lock is unavailable', async () => {
  const { defaults, trx, lock, buyers, matches, customers, accounts } =
    fixture();
  lock.mockResolvedValueOnce(undefined);

  await expect(defaults.create(trx, 'USD', admin)).resolves.toBeNull();
  expect(buyers).not.toHaveBeenCalled();
  expect(matches).not.toHaveBeenCalled();
  expect(customers.createCustomer).not.toHaveBeenCalled();
  expect(accounts.createAccount).not.toHaveBeenCalled();
});

/** Resolves each existing income account by name regardless of the query's result order. */
it('reuses all defaults without creation permissions', async () => {
  const { defaults, trx, customers, accounts, buyers, matches } = fixture();
  const fee = { ...sales, id: 43, name: 'WooCommerce Fee Income' };
  buyers.mockResolvedValueOnce([{ id: 10, active: true, currencyCode: 'USD' }]);
  matches.mockResolvedValueOnce([fee, sales, shipping]);

  const mappings = await defaults.create(trx, 'USD', new Ability());
  expect(mappings).toMatchObject({
    customerId: 10,
    salesAccountId: sales.id,
    shippingAccountId: shipping.id,
    feeAccountId: fee.id,
  });
  expect(matches).toHaveBeenCalledTimes(1);
  expect(customers.createCustomer).not.toHaveBeenCalled();
  expect(accounts.createAccount).not.toHaveBeenCalled();
});

/** Reuses the active sales account and creates missing defaults without account codes. */
it('leaves codes blank for new shipping and fee accounts', async () => {
  const { defaults, trx, customers, accounts } = fixture();
  await expect(defaults.create(trx, 'USD', admin)).resolves.toEqual({
    customerId: 1,
    salesAccountId: sales.id,
    shippingAccountId: 2,
    feeAccountId: 3,
    gateways: [],
    taxes: [],
    confirmNonInventory: false,
  });
  expect(customers.createCustomer).toHaveBeenCalledWith(
    {
      displayName: 'WooCommerce Customers',
      customerType: 'business',
      currencyCode: 'USD',
    },
    trx,
  );
  const income = { active: true, currencyCode: 'USD', accountType: 'income' };
  expect(accounts.createAccount.mock.calls).toStrictEqual([
    [{ ...income, name: shipping.name }, trx, accountOptions],
    [{ ...income, name: 'WooCommerce Fee Income' }, trx, accountOptions],
  ]);
});

/** Keeps the existing shipping account and its code intact. */
it('creates uncoded sales and fee accounts alongside a coded shipping account', async () => {
  const { defaults, trx, accounts, matches } = fixture();
  matches.mockResolvedValueOnce([{ ...shipping, code: '50003' }]);

  await expect(defaults.create(trx, 'USD', admin)).resolves.toMatchObject({
    salesAccountId: 2,
    shippingAccountId: shipping.id,
    feeAccountId: 3,
  });
  const income = { active: true, currencyCode: 'USD', accountType: 'income' };
  expect(accounts.createAccount.mock.calls).toStrictEqual([
    [{ ...income, name: sales.name }, trx, accountOptions],
    [{ ...income, name: 'WooCommerce Fee Income' }, trx, accountOptions],
  ]);
});

/** Never create half the defaults when the operator lacks either creation permission. */
it('keeps manual setup available without both creation permissions', async () => {
  const { defaults, trx, customers, accounts } = fixture();
  for (const subject of ['Customer', 'Account']) {
    const ability = new Ability([{ action: 'Create', subject }]);
    await expect(defaults.create(trx, 'USD', ability)).resolves.toBeNull();
  }
  expect(customers.createCustomer).not.toHaveBeenCalled();
  expect(accounts.createAccount).not.toHaveBeenCalled();
});

/** Do not silently reassign sales to an incompatible or ambiguous existing record. */
it('leaves conflicting names for manual review without creating duplicates', async () => {
  const { defaults, trx, customers, accounts, buyers, matches } = fixture();
  const buyer = { id: 10, active: true, currencyCode: 'USD' };
  buyers.mockResolvedValueOnce([buyer, { ...buyer, id: 11 }]);
  await expect(defaults.create(trx, 'USD', admin)).resolves.toBeNull();
  matches.mockResolvedValueOnce([sales, { ...sales, id: 43 }]);
  await expect(defaults.create(trx, 'USD', admin)).resolves.toBeNull();
  for (const conflict of [
    { active: false },
    { currencyCode: 'EUR' },
    { accountType: 'bank' },
  ]) {
    matches.mockResolvedValueOnce([{ ...sales, ...conflict }]);
    await expect(defaults.create(trx, 'USD', admin)).resolves.toBeNull();
  }
  expect(customers.createCustomer).not.toHaveBeenCalled();
  expect(accounts.createAccount).not.toHaveBeenCalled();
});
