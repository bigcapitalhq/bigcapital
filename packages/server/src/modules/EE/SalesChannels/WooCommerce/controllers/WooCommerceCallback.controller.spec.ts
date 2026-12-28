import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request = require('supertest');
import { EnterpriseLicenseService } from '@/modules/EnterpriseLicense/EnterpriseLicense.service';
import { WooCommerceAuthorizationService } from '../services/WooCommerceAuthorization.service';
import { WooCommerceCallbackController } from './WooCommerceCallback.controller';

const callback = '/sales-channels/woocommerce/authorize/callback';
const hasAccess = jest.fn();
const receive = jest.fn();
let app: INestApplication;

/** Hosts the callback without tenant middleware, as on WooCommerce's server-to-server request. */
beforeAll(async () => {
  const module = await Test.createTestingModule({
    controllers: [WooCommerceCallbackController],
    providers: [
      { provide: EnterpriseLicenseService, useValue: { hasAccess } },
      { provide: WooCommerceAuthorizationService, useValue: { receive } },
    ],
  }).compile();
  app = module.createNestApplication();
  await app.init();
});

/** Releases the test listener. */
afterAll(() => app.close());

/** Only a licensed callback may pass credentials to the pending approval. */
it('checks current Enterprise access before accepting a WooCommerce callback', async () => {
  const client = request(app.getHttpServer());
  hasAccess.mockReturnValueOnce(false).mockReturnValueOnce(true);
  await client.post(callback).send({}).expect(403);
  expect(receive).not.toHaveBeenCalled();
  await client.post(callback).send({}).expect(200, { success: true });
  expect(receive).toHaveBeenCalledTimes(1);
});
