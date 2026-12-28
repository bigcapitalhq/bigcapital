import { ConfigService } from '@nestjs/config';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { AccountEmailPolicy } from '@/modules/Auth/email.policy';
import type { TenancyContext } from '@/modules/Tenancy/TenancyContext.service';
import { SendInviteUserDto } from '../dtos/InviteUser.dto';
import { EditUserService } from './EditUser.service';
import { InviteTenantUserService } from './InviteUser.service';
import { SendBulkInvitesService } from './SendBulkInvites.service';

/**
 * Creates invite services with in-memory query stubs and a real event emitter.
 */
function createServices(blockDisposableEmails = true) {
  const emailPolicy = new AccountEmailPolicy(
    new ConfigService({ auth: { blockDisposableEmails } }),
  );
  const eventEmitter = new EventEmitter2();
  const emit = jest.spyOn(eventEmitter, 'emitAsync');
  const tenancy = {
    getSystemUser: jest.fn().mockResolvedValue({ id: 1 }),
  } as unknown as TenancyContext;
  const users = {
    findOne: jest.fn(),
    findById: jest.fn(),
    insertAndFetch: jest.fn(),
    updateAndFetchById: jest.fn(),
  };
  const userModel = jest.fn().mockReturnValue({
    query: jest.fn().mockReturnValue(users),
  });
  const roleModel = jest.fn().mockReturnValue({
    query: jest.fn().mockReturnValue({ findById: jest.fn() }),
  });
  const invites = new InviteTenantUserService(
    eventEmitter,
    tenancy,
    userModel,
    roleModel,
    emailPolicy,
  );
  const edits = new EditUserService(
    userModel,
    eventEmitter,
    tenancy,
    emailPolicy,
  );
  return { invites, edits, users, emit };
}

/** Checks that invitation paths respect the opt-in domain restriction. */
describe('Invitation email policy', () => {
  const blocked = { email: 'person@inbox.Mailinator.com', roleId: 2 };
  const recipientList = 'person@mailinator.com,other@example.org';
  const errorType = 'DISPOSABLE_EMAIL_NOT_ALLOWED';

  /** Allows valid disposable addresses through both send and resend when disabled. */
  it('sends and resends invitations to public inboxes when blocking is off', async () => {
    const { invites, users, emit } = createServices(false);
    const user = { ...blocked, id: 2, invitedAt: new Date(0) };
    users.insertAndFetch.mockResolvedValue(user);
    users.findById.mockResolvedValue(user);
    await expect(invites.sendInvite(blocked)).resolves.toEqual({
      invitedUser: user,
    });
    await expect(invites.resendInvite(user.id)).resolves.toEqual({ user });
    expect(emit).toHaveBeenCalledTimes(2);
  });

  /** Prevents multiple recipients from being treated as one mailbox. */
  it('rejects a recipient list in the email field', async () => {
    const dto = plainToInstance(SendInviteUserDto, {
      ...blocked,
      email: recipientList,
    });
    expect(await validate(dto)).toMatchObject([{ property: 'email' }]);
  });

  /** Checks for side effects of a rejected individual invitation. */
  it('rejects an invite without writing a user or emitting an event', async () => {
    const { invites, users, emit } = createServices();
    await expect(invites.sendInvite(blocked)).rejects.toMatchObject({
      errorType,
    });
    expect(users.insertAndFetch).not.toHaveBeenCalled();
    expect(emit).not.toHaveBeenCalled();
  });

  /** Keeps the existing per-recipient result contract for mixed batches. */
  it('sends only the allowed invitations in a batch', async () => {
    const { invites, users, emit } = createServices();
    const allowed = { email: 'teammate@example.org', roleId: 2 };
    users.insertAndFetch.mockResolvedValue(allowed);
    const bulk = new SendBulkInvitesService(invites);

    await expect(
      bulk.sendBulkInvites({ invites: [blocked, allowed] }),
    ).resolves.toEqual({
      invitedUsers: [allowed],
      failedInvites: [{ email: blocked.email, error: errorType }],
    });
    expect(users.insertAndFetch).toHaveBeenCalledTimes(1);
    expect(users.insertAndFetch).toHaveBeenCalledWith(
      expect.objectContaining(allowed),
    );
    expect(emit).toHaveBeenCalledTimes(1);
  });

  it.each([
    [blocked.email, errorType],
    [recipientList, 'INVITE_EMAIL_INVALID'],
  ])(
    'refuses to resend a legacy invite to %s',
    /**
     * Checks the stored recipient before issuing a replacement token.
     */
    async (email, expectedError) => {
      const { invites, users, emit } = createServices();
      users.findById.mockResolvedValue({ email });
      await expect(invites.resendInvite(2)).rejects.toMatchObject({
        errorType: expectedError,
      });
      expect(emit).not.toHaveBeenCalled();
    },
  );

  /** Ensures a pending account cannot be moved to a blocked address. */
  it('refuses to change a pending invite to a public inbox', async () => {
    const { edits, users, emit } = createServices();
    users.findById.mockReturnValue({
      throwIfNotFound: jest
        .fn()
        .mockResolvedValue({ email: 'original@example.org' }),
    });
    await expect(
      edits.editUser(2, { ...blocked, firstName: 'Jane', lastName: 'Doe' }),
    ).rejects.toMatchObject({ errorType });
    expect(users.updateAndFetchById).not.toHaveBeenCalled();
    expect(emit).not.toHaveBeenCalled();
  });
});
