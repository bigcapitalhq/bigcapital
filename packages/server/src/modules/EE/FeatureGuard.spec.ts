import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request = require('supertest');
import { Features } from '@/common/types/Features';
import { FeaturesManager } from '@/modules/Features/FeaturesManager';
import { AuthorizationGuard } from '@/modules/Roles/Authorization.guard';
import { PermissionGuard } from '@/modules/Roles/Permission.guard';
import { AuditLogsController } from './AuditLogs/AuditLogs.controller';
import { ManualJournalTemplatesController } from './ManualJournalTemplates/ManualJournalTemplates.controller';

/** Exercises the feature checks on both controllers for an authorized user. */
describe('Enterprise controller feature checks', () => {
  let app: INestApplication;
  const accessible = jest.fn();

  /** Starts the real controllers with only their data sources and permissions mocked. */
  beforeAll(async () => {
    const authorized = { canActivate: jest.fn().mockReturnValue(true) };
    const module = await Test.createTestingModule({
      controllers: [AuditLogsController, ManualJournalTemplatesController],
      providers: [{ provide: FeaturesManager, useValue: { accessible } }],
    })
      .overrideGuard(AuthorizationGuard)
      .useValue(authorized)
      .overrideGuard(PermissionGuard)
      .useValue(authorized)
      .useMocker(
        /** Supplies empty lists for the two query services. */
        () => ({
          getAuditLogs: jest.fn().mockResolvedValue([]),
          list: jest.fn().mockResolvedValue([]),
        }),
      )
      .compile();
    app = module.createNestApplication();
    await app.init();
  });

  /** Releases the HTTP server after the controller checks. */
  afterAll(() => app.close());

  it.each([
    ['/audit-logs', Features.AUDIT_LOGS],
    ['/manual-journal-templates', Features.MANUAL_JOURNAL_TEMPLATES],
  ])(
    'requires the current tenant to have access to %s',
    /** Verifies that the same route follows the feature manager on each request. */
    async (path, feature) => {
      accessible.mockResolvedValueOnce(false).mockResolvedValueOnce(true);
      await request(app.getHttpServer()).get(path).expect(403);
      expect(accessible).toHaveBeenLastCalledWith(feature);
      await request(app.getHttpServer()).get(path).expect(200, []);
      expect(accessible).toHaveBeenLastCalledWith(feature);
    },
  );
});
