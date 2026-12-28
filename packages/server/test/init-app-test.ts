import request = require('supertest');
import { WorkerHost } from '@nestjs/bullmq';
import { Scope } from '@nestjs/common';
import { DiscoveryService } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { useWooCommerceWebhookBody } from '@/modules/EE/SalesChannels/WooCommerce/utils/WooCommerceWebhookBody';
import { Test, TestingModule } from '@nestjs/testing';
import { AppModule } from '../src/modules/App/App.module';

let app: NestExpressApplication;

const email = 'kk@kk.com';
const password = '1231231230';

let orgainzationId = '';
let authenticationToken = '';
let AuthorizationHeader = '';
let authenticatedUserId: number | undefined;

/** Starts the test application and signs in to the seeded organization. */
beforeAll(async () => {
  const moduleFixture: TestingModule = await Test.createTestingModule({
    imports: [AppModule],
  }).compile();

  app = moduleFixture.createNestApplication<NestExpressApplication>({
    rawBody: true,
  });
  useWooCommerceWebhookBody(app, '');
  await app.init();

  const signinResponse = await request(app.getHttpServer())
    .post('/auth/signin')
    .send({ email, password });

  authenticationToken = signinResponse.body.access_token;
  AuthorizationHeader = `Bearer ${authenticationToken}`;
  orgainzationId = signinResponse.body.organization_id;
  authenticatedUserId = signinResponse.body.user_id;
});

/** Stops the suite's queue workers before closing its Nest application. */
afterAll(async () => {
  try {
    // Nest skips shutdown hooks on request-scoped providers, but their BullMQ
    // workers keep consuming jobs from subsequent suites until explicitly closed.
    const pending: Promise<void>[] = [];
    for (const provider of app.get(DiscoveryService).getProviders()) {
      if (
        provider.scope === Scope.REQUEST &&
        provider.instance instanceof WorkerHost
      ) {
        pending.push(provider.instance.onApplicationShutdown());
      }
    }
    await Promise.all(pending);
  } finally {
    await app.close();
  }
});
jest.retryTimes(3, { logErrorsBeforeRetry: true });

export {
  app,
  orgainzationId,
  authenticationToken,
  AuthorizationHeader,
  authenticatedUserId,
};
