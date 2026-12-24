import request = require('supertest');
import { app, AuthorizationHeader, orgainzationId } from './init-app-test';

describe('Dashboard (e2e)', () => {
  /** Expose the tracking switch to members without returning the project credential. */
  it('/dashboard/boot (GET)', () => {
    return request(app.getHttpServer())
      .get('/dashboard/boot')
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .expect(200)
      .expect(
        /** Only a boolean is needed to gate browser actions. */
        ({ body }) => {
          expect(body.analytics_enabled).toEqual(expect.any(Boolean));
          expect(body).not.toHaveProperty('posthog_api_key');
        },
      );
  });

  /** An unauthenticated caller must not be able to report actions. */
  it('requires authentication for dashboard interactions', async () => {
    await request(app.getHttpServer())
      .post('/interactions')
      .set('organization-id', orgainzationId)
      .send({ event: 'Document previewed' })
      .expect(401);
  });

  /** Real application guards and validation must reject injected IDs and server-only events. */
  it('accepts only whitelisted actions in the authenticated workspace', async () => {
    const client = request(app.getHttpServer());
    for (const body of [
      { event: 'Invoice fully paid' },
      { event: 'Upgrade clicked', tenant_id: 33 },
    ]) {
      await client
        .post('/interactions')
        .set('organization-id', orgainzationId)
        .set('Authorization', AuthorizationHeader)
        .send(body)
        .expect(400);
    }
    await client
      .post('/interactions')
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .send({ event: 'Documents bulk downloaded', count: 3 })
      .expect(204);
  });
});
