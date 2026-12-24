import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Ability } from '@casl/ability';
import type { Response } from 'express';
import { ValidationPipe } from '@/common/pipes/ClassValidation.pipe';
import { PermissionGuard } from '@/modules/Roles/Permission.guard';
import { AttachmentsController } from './Attachments.controller';
import { AbilitySubject } from '@/modules/Roles/Roles.types';
import { AttachmentAction } from './Attachments.types';
import { GetAttachmentsQueryDto } from './dtos/Attachment.dto';

describe('AttachmentsController authorization', () => {
  const reflector = new Reflector();
  const guard = new PermissionGuard(reflector);

  const ctx = (handler: any, ability: Ability) =>
    ({
      switchToHttp: () => ({ getRequest: () => ({ ability }) }),
      getHandler: () => handler,
      getClass: () => AttachmentsController,
    }) as any;

  const cases: Array<[string, string]> = [
    ['getAttachments', AttachmentAction.View],
    ['getAttachmentLinks', AttachmentAction.View],
    ['uploadAttachment', AttachmentAction.Create],
    ['linkDocument', AttachmentAction.Create],
    ['unlinkDocument', AttachmentAction.Delete],
    ['getAttachment', AttachmentAction.View],
    ['deleteAttachment', AttachmentAction.Delete],
    ['getAttachmentPresignedUrl', AttachmentAction.View],
  ];

  it.each(cases)(
    '%s is denied (403) for a role with no Attachment permission',
    (method) => {
      const deny = new Ability([]);
      expect(() =>
        guard.canActivate(ctx(AttachmentsController.prototype[method], deny)),
      ).toThrow(ForbiddenException);
    },
  );

  it.each(cases)(
    '%s is allowed for a role that grants the matching Attachment permission',
    (method, action) => {
      const allow = new Ability([
        { action, subject: AbilitySubject.Attachment },
      ] as any);
      expect(
        guard.canActivate(ctx(AttachmentsController.prototype[method], allow)),
      ).toBe(true);
    },
  );

  it('grants all attachment operations to a manage-all (admin) ability', () => {
    const admin = new Ability([{ action: 'manage', subject: 'all' }] as any);
    for (const [method] of cases) {
      expect(
        guard.canActivate(ctx(AttachmentsController.prototype[method], admin)),
      ).toBe(true);
    }
  });
});

/** Checks that pagination accepts numeric query strings and enforces the table limits. */
it('validates document page numbers and sizes', async () => {
  const pipe = new ValidationPipe();
  const metadata = { type: 'query', metatype: GetAttachmentsQueryDto } as const;
  await expect(
    pipe.transform({ page: '2', pageSize: '150' }, metadata),
  ).resolves.toEqual({ page: 2, pageSize: 150 });

  for (const query of [
    { page: '0' },
    { page: '1.5' },
    { pageSize: '0' },
    { pageSize: '151' },
  ]) {
    await expect(pipe.transform(query, metadata)).rejects.toBeInstanceOf(
      BadRequestException,
    );
  }
});

/** Checks that previews receive the original file bytes and MIME type. */
it('returns a binary preview for a tenant-prefixed key', async () => {
  const bytes = Buffer.from([0x89, 0x50, 0x4e, 0x47]);
  const get = jest.fn().mockResolvedValue({
    Body: { transformToByteArray: jest.fn().mockResolvedValue(bytes) },
    ContentType: 'image/png',
  });
  const controller = new AttachmentsController({ get } as never, null, null);
  const response = { attachment: jest.fn(), set: jest.fn(), send: jest.fn() };

  await controller.getAttachment(response as unknown as Response, 'tenant/key');
  expect(get).toHaveBeenCalledWith('tenant/key');
  expect(response.attachment).toHaveBeenCalledWith('tenant/key.png');
  expect(response.set).toHaveBeenCalledWith(
    'X-Content-Type-Options',
    'nosniff',
  );
  expect(response.set).toHaveBeenCalledWith('Content-Type', 'image/png');
  expect(response.send).toHaveBeenCalledWith(bytes);
});

/** The unlink action must remove a relation and never invoke the link handler. */
it('routes a document unlink to the removal service', async () => {
  const app = { unlink: jest.fn(), link: jest.fn() };
  const controller = new AttachmentsController(app as never, null, null);
  await controller.unlinkDocument(
    { modelRef: 'SaleInvoice', modelId: 5 },
    'tenant/file',
  );
  expect(app.unlink).toHaveBeenCalledWith('tenant/file', 'SaleInvoice', 5);
  expect(app.link).not.toHaveBeenCalled();
});
