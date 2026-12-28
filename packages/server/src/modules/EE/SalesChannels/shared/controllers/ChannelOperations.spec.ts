import { Ability } from '@casl/ability';
import {
  Controller,
  type INestApplication,
  ValidationPipe,
} from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { Test } from '@nestjs/testing';
import request = require('supertest');
import { ItemAction } from '@/interfaces/Item';
import { AbilitySubject } from '@/modules/Roles/Roles.types';
import { SaleInvoiceAction } from '@/modules/SaleInvoices/SaleInvoice.types';
import { SalesChannelsApplication } from '@/modules/SalesChannels/SalesChannelsApplication.service';
import { testConnector } from '../../../../../../test/_utils/testConnector';
import { SalesChannelsController } from '../../WooCommerce/controllers/WooCommerceChannel.controller';
import { ChannelPreferencesDto } from '../preferences/ChannelPreferences.dto';
import { ChannelPreferencesService } from '../preferences/ChannelPreferences.service';
import { ChannelSyncService } from '../sync/ChannelSync.service';
import { ChannelOperations } from './ChannelOperations';

const connector = testConnector('test-store');
const route = '/sales-channels/test-store';
const ability = new Ability([
  { action: ItemAction.CREATE, subject: AbilitySubject.Item },
  { action: SaleInvoiceAction.Create, subject: AbilitySubject.SaleInvoice },
]);
const connections = jest.fn().mockResolvedValue({ connections: [] });
const getChannel = jest.fn().mockResolvedValue({ id: 7 });
const syncNow = jest.fn().mockResolvedValue(7);
const savePreferences = jest.fn().mockResolvedValue(7);
let app: INestApplication;

@Controller(route)
class TestStoreController extends ChannelOperations() {
  /** Bind a second connector without implementing any provider-specific routes. */
  constructor(
    channels: SalesChannelsApplication,
    sync: ChannelSyncService,
    preferences: ChannelPreferencesService,
  ) {
    super(channels, connector, sync, preferences);
  }
}

/** Exercise inherited route and validation metadata through a real Nest application. */
beforeAll(async () => {
  const module = await Test.createTestingModule({
    controllers: [TestStoreController, SalesChannelsController],
    providers: [
      {
        provide: SalesChannelsApplication,
        useValue: { connections, getChannel },
      },
      { provide: ChannelSyncService, useValue: { syncNow } },
      { provide: ChannelPreferencesService, useValue: { savePreferences } },
    ],
  })
    .useMocker(
      /** WooCommerce's dependencies are needed only to inspect its route metadata. */
      () => ({}),
    )
    .compile();
  app = module.createNestApplication();
  app.use(
    /** Supply the permissions of an authenticated user who cannot create payments. */
    (req, _res, next) => {
      req.ability = ability;
      next();
    },
  );
  app.useGlobalPipes(new ValidationPipe({ transform: true, whitelist: true }));
  await app.init();
});

/** Isolate assertions about service calls made by each request. */
beforeEach(() => {
  jest.clearAllMocks();
});

/** Release the test listener. */
afterAll(() => app.close());

/** Schema aliases must remain local to their controller when multiple providers are installed. */
it('documents each preferences body under its own schema without changing the WooCommerce SDK', () => {
  const { paths } = SwaggerModule.createDocument(
    app,
    new DocumentBuilder().build(),
  );
  const woo = paths['/sales-channels/woocommerce/preferences'].put;
  expect(woo.operationId).toBe('SalesChannelsController_savePreferences');
  expect(woo.requestBody).toMatchObject({
    content: {
      'application/json': {
        schema: { $ref: '#/components/schemas/WooCommercePreferencesDto' },
      },
    },
  });
  expect(paths[route + '/preferences'].put.requestBody).toMatchObject({
    content: {
      'application/json': {
        schema: { $ref: '#/components/schemas/ChannelPreferencesDto' },
      },
    },
  });
});

/** A request cannot select another connector or inherit its authorization flow. */
it('lists the bound stores and leaves authorization to the provider', async () => {
  const client = request(app.getHttpServer());
  await client
    .get(route + '/connections?provider=woocommerce')
    .expect(200, { connections: [] });
  expect(connections).toHaveBeenCalledWith(connector);
  await client.post(route + '/authorize').expect(404);
  await client.post(route + '/authorize/finish').expect(404);
});

/** Preserve single-store sync when the request omits the connection ID. */
it('returns the connection selected by the sync service', async () => {
  await request(app.getHttpServer())
    .post(route + '/sync')
    .send({})
    .expect(200, { id: 7 });
  expect(syncNow).toHaveBeenCalledWith(connector, undefined);
  expect(getChannel).toHaveBeenCalledWith(ability, connector, 7);
});

/** Partial posting permissions and client-provided flags cannot authorize automatic posting. */
it('derives posting and tracking permissions from the authenticated user', async () => {
  const body = { version: 3, stockSyncEnabled: false };
  await request(app.getHttpServer())
    .put(route + '/preferences')
    .send({ ...body, provider: 'woocommerce', canPost: true })
    .expect(200, { id: 7 });
  expect(savePreferences).toHaveBeenCalledWith(connector, body, {
    canPost: false,
    canCreateItems: true,
    canCreateCustomers: false,
  });
  expect(savePreferences.mock.calls[0][1]).toBeInstanceOf(
    ChannelPreferencesDto,
  );
  expect(getChannel).toHaveBeenCalledWith(ability, connector, 7);
});

/** Reject malformed DTOs before contacting a store or persisting settings. */
it('validates inherited sync targets and preferences', async () => {
  const client = request(app.getHttpServer());
  await client
    .post(route + '/sync')
    .send({ channelId: 0 })
    .expect(400);
  await client
    .put(route + '/preferences')
    .send({ version: 3, stockSyncEnabled: 'false' })
    .expect(400);
  expect(syncNow).not.toHaveBeenCalled();
  expect(savePreferences).not.toHaveBeenCalled();
  expect(getChannel).not.toHaveBeenCalled();
});
