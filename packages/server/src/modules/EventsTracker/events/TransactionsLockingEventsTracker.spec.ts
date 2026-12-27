import { EventEmitterModule } from '@nestjs/event-emitter';
import { Test, TestingModule } from '@nestjs/testing';
import { AuditLogService } from '@/modules/AuditLogs/AuditLog.service';
import { FinancialAuditLogSubscriber } from '@/modules/AuditLogs/subscribers/FinancialAuditLog.subscriber';
import { AuditLogService as EnterpriseAuditLogService } from '@/modules/EE/AuditLogs/AuditLog.service';
import { FinancialAuditLogSubscriber as EnterpriseFinancialAuditLogSubscriber } from '@/modules/EE/AuditLogs/subscribers/FinancialAuditLog.subscriber';
import { TransactionsLockingService } from '@/modules/TransactionsLocking/commands/CommandTransactionsLockingService';
import { TransactionsLockingRepository } from '@/modules/TransactionsLocking/TransactionsLockingRepository';
import {
  TransactionsLockingGroup,
  TransactionsLockingType,
} from '@/modules/TransactionsLocking/types/TransactionsLocking.types';
import { EventTrackerService } from '../EventTracker.service';
import { TransactionsLockingEventsTracker } from './TransactionsLockingEventsTracker';

/** Exercise the real command and event listeners with isolated persistence and analytics. */
describe('Transaction locking events', () => {
  let moduleRef: TestingModule;
  let commands: TransactionsLockingService;
  const trackEvent = jest.fn();
  const record = jest.fn();
  const enterpriseRecord = jest.fn();
  const repository = {
    saveTransactionsLocking: jest.fn(),
    flagTransactionsLockingType: jest.fn(),
    getTransactionsLocking: jest.fn(),
    getTransactionsLockingType: jest
      .fn()
      .mockResolvedValue(TransactionsLockingType.Partial),
  };
  const module = TransactionsLockingGroup.Sales;
  const lockToDate = new Date('2025-06-30');
  const lock = { module, lockToDate, reason: 'Private closing note' };

  /** Register both editions of the audit subscriber against the same domain events. */
  beforeAll(async () => {
    moduleRef = await Test.createTestingModule({
      imports: [EventEmitterModule.forRoot()],
      providers: [
        TransactionsLockingService,
        TransactionsLockingEventsTracker,
        FinancialAuditLogSubscriber,
        EnterpriseFinancialAuditLogSubscriber,
        { provide: TransactionsLockingRepository, useValue: repository },
        { provide: EventTrackerService, useValue: { trackEvent } },
        { provide: AuditLogService, useValue: { record } },
        {
          provide: EnterpriseAuditLogService,
          useValue: { record: enterpriseRecord },
        },
      ],
    }).compile();
    await moduleRef.init();
    commands = moduleRef.get(TransactionsLockingService);
  });

  /** Reset captures before the next operation. */
  afterEach(() => {
    jest.clearAllMocks();
  });

  /** Release all subscribed event listeners. */
  afterAll(async () => {
    await moduleRef.close();
  });

  /** Check each change is counted once and sensitive details stay in the audit logs. */
  it('distinguishes locks and temporary unlocks and their cancellations', async () => {
    const unlockFromDate = new Date('2025-06-01');
    const unlockToDate = new Date('2025-06-15');
    const cancelReason = 'Private cancellation note';
    await commands.commandTransactionsLocking(module, lock);
    await commands.unlockTransactionsLockingPartially(module, {
      unlockFromDate,
      unlockToDate,
      reason: 'Private adjustment note',
    });
    await commands.cancelPartialTransactionsUnlock(module);
    await commands.cancelTransactionLocking(module, { reason: cancelReason });

    expect(trackEvent.mock.calls).toEqual([
      [{ event: 'Transactions locking locked', properties: { module } }],
      [
        {
          event: 'Transactions locking partially unlocked',
          properties: { module },
        },
      ],
      [
        {
          event: 'Transactions locking partially unlock cancelled',
          properties: { module },
        },
      ],
      [{ event: 'Transactions locking cancelled', properties: { module } }],
    ]);
    const audit = {
      action: 'locking_changed',
      subject: 'TransactionsLocking',
      subjectId: null,
    };
    for (const write of [record, enterpriseRecord]) {
      expect(write.mock.calls).toEqual([
        [{ ...audit, metadata: { module, lockToDate } }],
        [{ ...audit, metadata: { module, unlockFromDate, unlockToDate } }],
        [{ ...audit, metadata: { module, partialUnlockCanceled: true } }],
        [{ ...audit, metadata: { module, cancelReason } }],
      ]);
    }
  });

  /** Failed writes must never count as successful locking changes. */
  it('skips analytics and audit logs when the lock cannot be saved', async () => {
    repository.flagTransactionsLockingType.mockRejectedValueOnce(
      new Error('save failed'),
    );
    await expect(
      commands.commandTransactionsLocking(module, lock),
    ).rejects.toThrow('save failed');
    expect(trackEvent).not.toHaveBeenCalled();
    expect(record).not.toHaveBeenCalled();
    expect(enterpriseRecord).not.toHaveBeenCalled();
  });
});
