import { Test } from '@nestjs/testing';
import { ClsService } from 'nestjs-cls';
import { Features } from '@/common/types/Features';
import { FeaturesManager } from '@/modules/Features/FeaturesManager';
import { TENANCY_DB_CONNECTION } from '@/modules/Tenancy/TenancyDB/TenancyDB.constants';
import { AuditLogService } from './AuditLog.service';
import { AuditLog } from './models/AuditLog.model';

/** Audit events must respect the same feature switch as the audit log API. */
describe('Audit log recording', () => {
  /** Rechecks access for every event, including after a license is revoked. */
  it('only records financial changes while audit logging is available', async () => {
    const accessible = jest
      .fn()
      .mockResolvedValueOnce(true)
      .mockResolvedValueOnce(false);
    const insert = jest.fn();
    const query = jest.fn().mockReturnValue({ insert });
    const model = jest.fn().mockReturnValue({ query });
    const module = await Test.createTestingModule({
      providers: [
        AuditLogService,
        { provide: FeaturesManager, useValue: { accessible } },
        { provide: ClsService, useValue: { get: jest.fn() } },
        { provide: AuditLog.name, useValue: model },
        { provide: TENANCY_DB_CONNECTION, useValue: jest.fn() },
      ],
    }).compile();
    const audit = module.get(AuditLogService);
    const event = { action: 'create', subject: 'Bill' };
    await audit.record(event);
    expect(insert).toHaveBeenCalledWith(expect.objectContaining(event));
    await audit.record(event);
    expect(accessible).toHaveBeenCalledTimes(2);
    expect(accessible).toHaveBeenLastCalledWith(Features.AUDIT_LOGS);
    expect(model).toHaveBeenCalledTimes(1);
    expect(insert).toHaveBeenCalledTimes(1);
    await module.close();
  });
});
