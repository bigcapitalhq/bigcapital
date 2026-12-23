import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request = require('supertest');
import { EnterpriseLicenseService } from '@/modules/EnterpriseLicense/EnterpriseLicense.service';
import { ShopifyApi } from './ShopifyApi';
import { ShopifyAppController } from './ShopifyApp.controller';
import { ShopifyPairingService } from './ShopifyPairing.service';
import { ShopifyUninstallService } from './ShopifyUninstall.service';

const base = '/sales-channels/shopify';
const shop = 'demo-store.myshopify.com';
const hasAccess = jest.fn();
const api = {
  isConfigured: jest.fn().mockReturnValue(true),
  clientId: jest.fn().mockReturnValue('test-app'),
  authenticate: jest.fn().mockResolvedValue({ shop }),
};
const pairing = { inspect: jest.fn(), approve: jest.fn() };
const receive = jest.fn();
let app: INestApplication;

/** Hosts Shopify's public routes without a Bigcapital user or workspace. */
beforeAll(async () => {
  const module = await Test.createTestingModule({
    controllers: [ShopifyAppController],
    providers: [
      { provide: EnterpriseLicenseService, useValue: { hasAccess } },
      { provide: ShopifyApi, useValue: api },
      { provide: ShopifyPairingService, useValue: pairing },
      { provide: ShopifyUninstallService, useValue: { receive } },
    ],
  }).compile();
  app = module.createNestApplication({ rawBody: true });
  await app.init();
});

/** Releases the test listener. */
afterAll(() => app.close());

it.each([
  ['get', '/app', api.isConfigured],
  ['post', '/app/session', api.authenticate],
  ['post', '/app/inspect', pairing.inspect],
  ['post', '/app/approve', pairing.approve],
] as const)(
  'checks Enterprise access before %s %s',
  /** Checks each route independently of the browser's previous license state. */
  async (method, path, handler) => {
    const client = request(app.getHttpServer());
    hasAccess.mockReturnValueOnce(false).mockReturnValueOnce(true);
    await client[method](base + path)
      .query({ shop })
      .expect(403);
    expect(handler).not.toHaveBeenCalled();
    await client[method](base + path)
      .query({ shop })
      .send({})
      .expect(200);
    expect(handler).toHaveBeenCalledTimes(1);
  },
);

/** Expired licenses must still allow Shopify's signature verifier to process revocations. */
it('forwards the original uninstall body and signature after license expiry', async () => {
  hasAccess.mockReturnValue(false);
  const raw = '{ "id": 777 }';
  await request(app.getHttpServer())
    .post(base + '/webhooks/uninstalled')
    .set('Content-Type', 'application/json')
    .set('X-Shopify-Hmac-Sha256', 'test-signature')
    .send(raw)
    .expect(200, { received: true });
  expect(receive).toHaveBeenCalledWith(
    Buffer.from(raw),
    expect.objectContaining({ 'x-shopify-hmac-sha256': 'test-signature' }),
  );
});
