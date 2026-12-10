import request = require('supertest');
import { faker } from '@faker-js/faker';
import { Knex } from 'knex';
import { app, AuthorizationHeader, orgainzationId } from './init-app-test';
import { SystemKnexConnection } from '../src/modules/System/SystemDB/SystemDB.constants';

describe('Users Invite (e2e)', () => {
  it('/invite (PATCH)', () => {
    return request(app.getHttpServer())
      .patch('/invite')
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .send({
        email: faker.internet.email(),
        roleId: 1,
      })
      .expect(200);
  });

  it('revokes the invite token once the pending user is deleted', async () => {
    const email = faker.internet.email();
    const inviteResponse = await request(app.getHttpServer())
      .patch('/invite')
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .send({ email, roleId: 1 })
      .expect(200);

    const tenantUserId = inviteResponse.body.invited_user.id;
    const systemKnex = app.get<Knex>(SystemKnexConnection);
    const invite = await systemKnex('user_invites').where({ email }).first();

    expect(invite).toBeDefined();

    // The invitation is valid before the pending user is removed.
    await request(app.getHttpServer())
      .get(`/invite/check/${invite.token}`)
      .expect(200);

    await request(app.getHttpServer())
      .delete(`/users/${tenantUserId}`)
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .expect(200);

    // The same token is now rejected by both endpoints.
    await request(app.getHttpServer())
      .get(`/invite/check/${invite.token}`)
      .expect(400)
      .expect((response) => {
        expect(response.body.errors[0].type).toBe('INVITE_TOKEN_INVALID');
      });

    await request(app.getHttpServer())
      .post(`/invite/accept/${invite.token}`)
      .send({
        firstName: 'John',
        lastName: 'Doe',
        password: 'StrongPassword123!',
      })
      .expect(400)
      .expect((response) => {
        expect(response.body.errors[0].type).toBe('INVITE_TOKEN_INVALID');
      });

    // The invite row is revoked, not left behind.
    const remainingInvite = await systemKnex('user_invites')
      .where({ email })
      .first();

    expect(remainingInvite).toBeUndefined();
  });
});
