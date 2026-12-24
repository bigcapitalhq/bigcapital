import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request = require('supertest');
import { ValidationPipe } from '@/common/pipes/ClassValidation.pipe';
import { EventTrackerService } from './EventTracker.service';
import { InteractionController } from './Interaction.controller';

/** Verify the browser boundary with the application's DTO validation. */
describe('Dashboard interaction tracking', () => {
  let app: INestApplication;
  const trackEvent = jest.fn();

  /** Use a local capture spy without relying on a configured PostHog project. */
  beforeAll(async () => {
    const module = await Test.createTestingModule({
      controllers: [InteractionController],
      providers: [{ provide: EventTrackerService, useValue: { trackEvent } }],
    }).compile();
    app = module.createNestApplication();
    app.useGlobalPipes(new ValidationPipe());
    await app.init();
  });

  /** Isolate the calls from each request. */
  afterEach(() => trackEvent.mockClear());

  /** Release the HTTP listener. */
  afterAll(() => app.close());

  /** Only the count of successfully archived documents can cross the boundary. */
  it('accepts a single summary for a bulk download', async () => {
    await request(app.getHttpServer())
      .post('/interactions')
      .send({ event: 'Documents bulk downloaded', count: 4 })
      .expect(204);
    expect(trackEvent.mock.calls).toEqual([
      [
        {
          event: 'Documents bulk downloaded',
          properties: { isBulk: true, recordCount: 4 },
        },
      ],
    ]);
  });

  it.each([
    { event: 'Upgrade clicked', surface: 'go-checkout' },
    { event: 'Report exported', format: 'pdf' },
    { event: 'Workspace switched' },
    { event: 'Audit log filtered' },
  ])(
    'allows $event with fixed labels',
    /** Allow explicitly selected surfaces and formats. */
    async ({ event, ...properties }) => {
      await request(app.getHttpServer())
        .post('/interactions')
        .send({ event, ...properties })
        .expect(204);
      expect(trackEvent).toHaveBeenCalledWith({ event, properties });
    },
  );

  it.each([
    { event: 'Invoice fully paid' },
    { event: 'Workspace switched', tenantId: 45, userId: 8 },
    { event: 'Upgrade clicked', surface: 'Customer name' },
    { event: 'Report exported', format: 'file.csv' },
    { event: 'Audit log filtered', filters: { email: 'sensitive' } },
    { event: 'Document downloaded', properties: { name: 'private' } },
    { event: 'Documents bulk downloaded', count: -1 },
  ])(
    'rejects spoofed outcomes and unsafe data for $event',
    /** Invalid fields must never reach the tracker. */
    async (body) => {
      await request(app.getHttpServer())
        .post('/interactions')
        .send(body)
        .expect(400);
      expect(trackEvent).not.toHaveBeenCalled();
    },
  );
});
