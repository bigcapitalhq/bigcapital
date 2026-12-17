import request = require('supertest');
import { WorkerHost } from '@nestjs/bullmq';
import { INestApplication, Scope } from '@nestjs/common';
import { DiscoveryService } from '@nestjs/core';
import { Test, TestingModule } from '@nestjs/testing';
import { AppModule } from '../src/modules/App/App.module';

let app: INestApplication;

const email = 'kk@kk.com';
const password = '1231231230';

let orgainzationId = '';
let authenticationToken = '';
let AuthorizationHeader = '';
let authenticatedUserId: number | undefined;

beforeAll(async () => {
  const moduleFixture: TestingModule = await Test.createTestingModule({
    imports: [AppModule],
  }).compile();

  app = moduleFixture.createNestApplication();
  await app.init();

  const signinResponse = await request(app.getHttpServer())
    .post('/auth/signin')
    .send({ email, password });

  authenticationToken = signinResponse.body.access_token;
  AuthorizationHeader = `Bearer ${authenticationToken}`;
  orgainzationId = signinResponse.body.organization_id;
  authenticatedUserId = signinResponse.body.user_id;
});

/** Stop request-scoped queue workers before the next suite starts consuming jobs. */
afterAll(async () => {
  try {
    // Nest skips shutdown hooks for request-scoped providers, but BullMQ
    // attaches a long-lived worker to each processor when the app starts.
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
