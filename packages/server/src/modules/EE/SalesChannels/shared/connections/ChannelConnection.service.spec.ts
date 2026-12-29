import { Ability } from '@casl/ability';
import { ConflictException } from '@nestjs/common';
import type { ModuleRef } from '@nestjs/core';
import type { Knex } from 'knex';
import { UniqueViolationError } from 'objection';
import { channelProviderId } from '@/modules/SalesChannels/ChannelIdentifiers';
import { SalesChannel } from '@/modules/SalesChannels/models/SalesChannel';
import type { SalesChannelsApplication } from '@/modules/SalesChannels/SalesChannelsApplication.service';
import { storeUrlHash } from '@/modules/SalesChannels/storeUrlHash';
import type { TenancyContext } from '@/modules/Tenancy/TenancyContext.service';
import { ChannelDefaultMappingsService } from '../mappings/ChannelDefaultMappings.service';
import { ChannelConnectionService } from './ChannelConnection.service';
import { ChannelConnectionValidator } from './ChannelConnectionValidator';

const provider = channelProviderId('test-store');
const storeUrl = 'https://shop.example/Books';
const settings = { storeUrl, version: 0, name: '  Books  ' };
const installation = {
  encryptedCredentials: 'sealed',
  defaultNames: {
    customer: 'Readers',
    sales: 'Books',
    shipping: 'Post',
    fee: 'Fees',
  },
};
const ability = new Ability();

/** Exercise the shared connection flow with a provider that does not install webhooks. */
function fixture() {
  const trx = {} as Knex.Transaction;
  const findOne = jest.fn();
  const insert = jest.fn().mockResolvedValue({ id: 7 });
  const query = jest
    .fn()
    .mockReturnValue({ select: jest.fn().mockReturnThis(), findOne, insert });
  const model = jest.fn().mockReturnValue({
    query,
    /** Use the same transaction for the store and the default accounting records. */
    transaction: (run: (transaction: Knex.Transaction) => Promise<number>) =>
      run(trx),
  });
  const store = jest.fn();
  const updateVersion = jest.fn();
  const channels = {
    store,
    updateVersion,
  } as unknown as SalesChannelsApplication;
  const tenancy = {
    getTenantMetadata: jest
      .fn()
      .mockResolvedValue({ baseCurrency: 'CAD', timezone: 'America/Toronto' }),
  } as unknown as TenancyContext;
  const create = jest.fn().mockResolvedValue({ customerId: 42 });
  const resolve = jest.fn().mockResolvedValue({ create });
  const validator = new ChannelConnectionValidator(model, channels);
  const connections = new ChannelConnectionService(model, channels, tenancy, {
    resolve,
  } as unknown as ModuleRef);
  return {
    validator,
    connections,
    trx,
    query,
    findOne,
    insert,
    store,
    updateVersion,
    create,
    resolve,
  };
}

/** Restore the tenant clock after checking the first order date. */
afterEach(() => {
  jest.restoreAllMocks();
});

/** The initial scan starts yesterday in the workspace's time zone, even near UTC midnight. */
it('scopes the canonical store to its provider and seeds defaults on the insert transaction', async () => {
  jest.spyOn(Date, 'now').mockReturnValue(Date.parse('2026-03-23T02:00:00Z'));
  const {
    validator,
    connections,
    query,
    insert,
    findOne,
    create,
    resolve,
    trx,
  } = fixture();
  const connection = await validator.validate(provider, settings);
  expect(findOne).toHaveBeenCalledWith({
    provider,
    storeUrlHash: storeUrlHash(storeUrl),
  });
  await expect(
    connections.connect(connection, installation, ability),
  ).resolves.toBe(7);
  expect(resolve).toHaveBeenCalledWith(ChannelDefaultMappingsService);
  expect(create).toHaveBeenCalledWith(
    trx,
    'CAD',
    ability,
    installation.defaultNames,
  );
  expect(query).toHaveBeenLastCalledWith(trx);
  expect(insert).toHaveBeenCalledWith({
    provider,
    name: 'Books',
    storeUrl,
    storeUrlHash: storeUrlHash(storeUrl),
    version: 1,
    credentials: 'sealed',
    webhookRoute: null,
    pendingWebhook: null,
    status: 'connected',
    transactionStartDate: '2026-03-21',
    mappings: JSON.stringify({ customerId: 42 }),
  });
});

/** The early lookup and the tenant uniqueness constraint report the same recoverable conflict. */
it('rejects both an existing store and a competing first connection', async () => {
  const { validator, connections, findOne, insert } = fixture();
  findOne.mockResolvedValueOnce({ id: 7 });
  await expect(validator.validate(provider, settings)).rejects.toThrow(
    'Reconnect the existing store',
  );
  const connection = await validator.validate(provider, settings);
  insert.mockRejectedValueOnce(Object.create(UniqueViolationError.prototype));
  await expect(
    connections.connect(connection, installation, ability),
  ).rejects.toThrow('Reconnect the existing store');
});

/** Rotating keys preserves the store identity, saved mappings and sync checkpoints. */
it('updates only the reviewed installation and skips accounting defaults on rotation', async () => {
  const { validator, connections, store, updateVersion, insert, resolve, trx } =
    fixture();
  const current = Object.assign(new SalesChannel(), {
    id: 7,
    provider,
    storeUrl,
    version: 4,
    mappings: '{"customerId":10}',
    syncCursor: 42,
  });
  store.mockResolvedValue(current);
  const rotation = { ...settings, version: 4, channelId: 7 };
  await expect(
    validator.validate(provider, { ...rotation, version: 3 }),
  ).rejects.toThrow(ConflictException);
  await expect(
    validator.validate(provider, {
      ...rotation,
      storeUrl: storeUrl.toLowerCase(),
    }),
  ).rejects.toThrow('original store');
  const connection = await validator.validate(provider, rotation);
  expect(store).toHaveBeenLastCalledWith(provider, 7);
  await expect(
    connections.connect(connection, installation, ability),
  ).resolves.toBe(7);
  expect(updateVersion).toHaveBeenCalledWith(
    current,
    {
      name: 'Books',
      credentials: 'sealed',
      webhookRoute: null,
      pendingWebhook: null,
      status: 'connected',
    },
    trx,
  );
  expect(insert).not.toHaveBeenCalled();
  expect(resolve).not.toHaveBeenCalled();
});
