import {
  BadGatewayException,
  BadRequestException,
  ForbiddenException,
} from '@nestjs/common';
import Stripe from 'stripe';
import { previewWindow } from '@/modules/SalesChannels/ChannelOrderPreview';
import { StripeCheckoutClient } from './StripeCheckout.client';

jest.mock(
  'stripe',
  /** Replace the SDK constructor to ensure that no tests can contact Stripe. */
  () => ({ default: jest.fn() }),
);

const key = 'rk_test_' + 'x'.repeat(24);
const zone = 'America/New_York';
const window = previewWindow(
  { fromDate: '2026-03-08', toDate: '2026-03-08' },
  zone,
);
const start = Date.parse('2026-03-08T05:00:00Z') / 1000;
const end = Date.parse('2026-03-09T04:00:00Z') / 1000;

/** Fakes only Stripe SDK resources and leaves the actual snapshot projection in place. */
function reader() {
  const accounts = { retrieve: jest.fn() };
  const sessions = {
    list: jest.fn(),
    retrieve: jest.fn(),
    listLineItems: jest.fn(),
  };
  jest
    .mocked(Stripe)
    .mockReset()
    .mockImplementation(
      /** Supply a fresh fake SDK for each read. */
      () => ({ accounts, checkout: { sessions } }) as unknown as Stripe,
    );
  return { client: new StripeCheckoutClient(), sessions, accounts };
}

/** Builds a cursor page with an explicit continuation flag. */
function page(data: unknown[], more = false) {
  return { object: 'list', data, has_more: more };
}

/** Simulates a completed Checkout session still awaiting collection. */
function checkout(id: string, created = start) {
  return {
    id: 'cs_test_' + id,
    object: 'checkout.session',
    status: 'complete',
    mode: 'payment',
    currency: 'usd',
    livemode: false,
    created,
    amount_total: 1000,
    amount_subtotal: 1000,
    total_details: { amount_discount: 0, amount_shipping: null, amount_tax: 0 },
    automatic_tax: { enabled: false },
    payment_status: 'unpaid',
    payment_intent: null,
    customer_email: 'buyer@example.org',
  };
}

/** Builds a single line without including a buyer or shipping address. */
function item(id: string, amount = 1000) {
  return {
    id: 'li_' + id,
    object: 'item',
    currency: 'usd',
    description: 'Pass ' + id,
    quantity: 1,
    amount_subtotal: amount,
    amount_total: amount,
    amount_tax: 0,
    amount_discount: 0,
  };
}

/** Require a verified identity and restrict the probe to one session. */
async function verifyEmptyAccount() {
  const { client, accounts, sessions } = reader();
  accounts.retrieve.mockResolvedValue({ id: 'acct_A1', email: 'secret' });
  sessions.list.mockResolvedValue(page([]));
  expect(await client.verify(key)).toBe('acct_A1');
  expect(accounts.retrieve).toHaveBeenCalledWith();
  expect(sessions.list).toHaveBeenCalledWith({
    limit: 1,
    status: 'complete',
    expand: [
      'data.payment_intent.latest_charge.refunds',
      'data.shipping_cost.taxes',
    ],
  });
  expect(Stripe).toHaveBeenCalledWith(key, {
    apiVersion: '2024-06-20',
    timeout: 10000,
    maxNetworkRetries: 1,
    telemetry: false,
  });
}

it(
  'checks account and Checkout access even when the account has no orders',
  verifyEmptyAccount,
);

/** Keep invalid credentials away from Stripe and bad identities out of storage. */
async function rejectInvalidCredentials() {
  const { client, accounts, sessions } = reader();
  await expect(client.verify(key.replace('rk_', 'sk_'))).rejects.toThrow(
    BadRequestException,
  );
  expect(Stripe).not.toHaveBeenCalled();
  accounts.retrieve.mockResolvedValue({ id: 'acct_../wrong' });
  await expect(client.verify(key)).rejects.toThrow(BadGatewayException);
  expect(sessions.list).not.toHaveBeenCalled();
}

it(
  'rejects unrestricted credentials and invalid account IDs',
  rejectInvalidCredentials,
);

it.each([401, 403, 429, 500])(
  'sanitizes Stripe errors with HTTP status %i',
  /** Discard provider errors even when the first probe succeeded. */
  async (statusCode) => {
    const { client, accounts, sessions } = reader();
    accounts.retrieve.mockResolvedValue({ id: 'acct_A1' });
    sessions.list.mockRejectedValue({
      statusCode,
      message: 'Invalid ' + key,
      headers: { private: 'buyer@example.org' },
    });
    const result = client.verify(key);
    await expect(result).rejects.toThrow(
      statusCode === 401 || statusCode === 403
        ? ForbiddenException
        : BadGatewayException,
    );
    await expect(result).rejects.not.toThrow(/rk_test|buyer/);
  },
);

/** Cursor progression follows all API records, including unsupported modes. */
async function scanPaginatedOrders() {
  const { client, sessions } = reader();
  const first = checkout('A', end - 1);
  const lines = [item('one', 800), item('two', 200)];
  sessions.list
    .mockResolvedValueOnce(
      page(
        [
          first,
          { ...checkout('B'), mode: 'subscription' },
          { ...checkout('C'), mode: 'setup', currency: null },
        ],
        true,
      ),
    )
    .mockResolvedValueOnce(page([checkout('D')]));
  sessions.listLineItems
    .mockResolvedValueOnce(page([lines[0]], true))
    .mockResolvedValueOnce(page([lines[1]]))
    .mockResolvedValueOnce(page([item('three')]));
  const rows = await client.scan(key, window, zone);
  expect(sessions.list).toHaveBeenNthCalledWith(1, {
    created: { gte: start, lt: end },
    limit: 100,
    status: 'complete',
    expand: [
      'data.payment_intent.latest_charge.refunds',
      'data.shipping_cost.taxes',
    ],
  });
  expect(sessions.list).toHaveBeenNthCalledWith(
    2,
    expect.objectContaining({
      starting_after: 'cs_test_C',
    }),
  );
  expect(sessions.listLineItems).toHaveBeenNthCalledWith(2, first.id, {
    limit: 100,
    starting_after: 'li_one',
    expand: ['data.taxes'],
  });
  expect(sessions.listLineItems).toHaveBeenCalledTimes(3);
  expect(rows).toMatchObject([
    {
      orderId: first.id,
      sourceStatus: 'unpaid',
      lines: [{ amount: 8 }, { amount: 2 }],
    },
    { orderId: 'cs_test_D', sourceStatus: 'unpaid' },
  ]);
  expect(JSON.stringify(rows)).not.toContain('buyer@example.org');
  sessions.retrieve.mockResolvedValue(first);
  sessions.listLineItems.mockResolvedValue(page(lines));
  const current = await client.read(key, first.id, zone);
  expect(sessions.retrieve).toHaveBeenCalledWith(first.id, {
    expand: ['payment_intent.latest_charge.refunds', 'shipping_cost.taxes'],
  });
  expect(current.sourceHash).toBe(rows[0].sourceHash);
}

it(
  'follows both cursors, honors daylight saving boundaries and skips setup and subscription sessions',
  scanPaginatedOrders,
);

/** Distinguish a valid empty scan from a malformed continuation. */
async function checkWindow() {
  const { client, sessions } = reader();
  sessions.list.mockResolvedValue(page([]));
  expect(await client.scan(key, window, zone)).toEqual([]);
  await expect(
    client.scan(key, { ...window, to: new Date('2026-05-01') }, zone),
  ).rejects.toThrow(BadRequestException);
  expect(sessions.list).toHaveBeenCalledTimes(1);
}

it(
  'accepts a genuinely empty preview and refuses unbounded calendar windows',
  checkWindow,
);

it.each([
  page([], true),
  { object: 'list', data: [] },
  page([checkout('A', end)]),
  page([checkout('A', start - 1)]),
  page([checkout('A'), checkout('B', end - 1)]),
  page([checkout('A'), checkout('A')]),
  page([{ ...checkout('A'), livemode: true }]),
  page([{ ...checkout('A'), id: 'cs_live_A' }]),
  page([{ ...checkout('A'), mode: 'other' }]),
  page([{ ...checkout('A'), status: 'open' }]),
])(
  'rejects incomplete or inconsistent session page %#',
  /** Never read lines using an unverified or out-of-scope identity. */
  async (response) => {
    const { client, sessions } = reader();
    sessions.list.mockResolvedValue(response);
    await expect(client.scan(key, window, zone)).rejects.toThrow(
      BadGatewayException,
    );
    expect(sessions.listLineItems).not.toHaveBeenCalled();
  },
);

it.each([page([]), page([item('one')]), page([item('../wrong')])])(
  'rejects a missing, repeated or malformed line on a later page %#',
  /** Discard the whole scan even if the first page appeared complete. */
  async (response) => {
    const { client, sessions } = reader();
    sessions.list.mockResolvedValue(page([checkout('A')]));
    sessions.listLineItems
      .mockResolvedValueOnce(page([item('one')], true))
      .mockResolvedValueOnce(response);
    await expect(client.scan(key, window, zone)).rejects.toThrow(
      BadGatewayException,
    );
  },
);

/** Enforce the scan budget even for a busy subscription account. */
async function enforceSessionLimit() {
  const { client, sessions } = reader();
  for (let index = 0; index < 5; index++) {
    const records = Array.from(
      { length: 100 },
      /** Use a unique ID for each unsupported subscription record. */
      (_, row) => ({
        ...checkout(String(index * 100 + row)),
        mode: 'subscription',
      }),
    );
    sessions.list.mockResolvedValueOnce(page(records, true));
  }
  await expect(client.scan(key, window, zone)).rejects.toThrow(
    BadRequestException,
  );
  expect(sessions.list).toHaveBeenCalledTimes(5);
}

it(
  'rejects oversized scans without publishing the first 500 completed sessions',
  enforceSessionLimit,
);

/** Do not fetch lines for a different order or expose an untrusted path to the SDK. */
async function checkApprovalIdentity() {
  const { client, sessions } = reader();
  await expect(client.read(key, 'cs_test_../wrong', zone)).rejects.toThrow(
    BadRequestException,
  );
  expect(sessions.retrieve).not.toHaveBeenCalled();
  sessions.retrieve.mockResolvedValue(checkout('B'));
  await expect(client.read(key, 'cs_test_A', zone)).rejects.toThrow(
    BadGatewayException,
  );
  expect(sessions.listLineItems).not.toHaveBeenCalled();
}

it(
  'checks session identity and mode on every approval read',
  checkApprovalIdentity,
);
