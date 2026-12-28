import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { testConnector } from '../../../test/_utils/testConnector';
import {
  channelProviderId,
  validChannelExternalId,
} from './ChannelIdentifiers';
import { ChannelActionDto, ChannelMappingsDto } from './SalesChannel.dto';

const { rules } = testConnector('test-store');
const refundId = 'gid://test/Refund/9007199254740993';
const confirmation = {
  action: 'confirmRefund',
  revision: 'a'.repeat(64),
  refundId,
  refundDate: '2026-10-01',
};

/** Protect the unique provider name from case folding and truncation in the tenant database. */
it('requires a stable provider slug that fits the channel column', () => {
  expect(channelProviderId('test-store_2')).toBe('test-store_2');
  for (const invalid of ['', 'Store', 'test store', 'a'.repeat(33)]) {
    expect(
      /** Reject invalid provider definitions before registering the connector. */
      () => channelProviderId(invalid),
    ).toThrow('Invalid sales channel provider ID');
  }
});

/** The wire format preserves external identifiers exactly, including long digit sequences. */
it('accepts opaque tax and refund IDs for providers with nonnumeric keys', () => {
  const action = plainToInstance(ChannelActionDto, confirmation);
  const mappings = plainToInstance(ChannelMappingsDto, {
    version: 1,
    customerId: 2,
    salesAccountId: 3,
    shippingAccountId: 3,
    feeAccountId: 3,
    confirmNonInventory: true,
    gateways: [],
    taxes: [{ rateId: 'tax-us', taxRateId: 4 }],
  });
  expect(validateSync(action)).toEqual([]);
  expect(validateSync(mappings)).toEqual([]);
  expect(action.refundId).toBe(refundId);
  expect(validChannelExternalId(action.refundId, rules.refundKey)).toBe(true);
  expect(validChannelExternalId(mappings.taxes[0].rateId, rules.taxKey)).toBe(
    true,
  );
  expect(validChannelExternalId('7', rules.taxKey)).toBe(false);
});

/** Check both request validation and provider evidence before recording any claim. */
it('rejects empty, non-string, unsafe or oversized refund identifiers', () => {
  for (const value of [
    '',
    42,
    'bad id',
    'a\u0000b',
    '\ud800',
    'id-\u{1f4e6}',
    'a'.repeat(65),
  ]) {
    const action = plainToInstance(ChannelActionDto, {
      ...confirmation,
      refundId: value,
    });
    expect(validateSync(action)).toMatchObject([{ property: 'refundId' }]);
    expect(validChannelExternalId(action.refundId, /.*/)).toBe(false);
  }
});
