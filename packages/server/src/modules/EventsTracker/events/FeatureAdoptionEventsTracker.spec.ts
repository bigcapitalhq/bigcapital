import { Logger } from '@nestjs/common';
import { EventEmitter2, EventEmitterModule } from '@nestjs/event-emitter';
import { Test, type TestingModule } from '@nestjs/testing';
import { ClsService } from 'nestjs-cls';
import { setImmediate } from 'node:timers/promises';
import { events } from '@/common/events/events';
import { batchEvents } from '@/modules/EE/Batches/Batches.events';
import { budgetEvents } from '@/modules/EE/Budgets/Budgets.events';
import { BudgetVsActualApplication } from '@/modules/EE/BudgetVsActual/BudgetVsActualApplication';
import type { IBudgetVsActualQuery } from '@/modules/EE/BudgetVsActual/BudgetVsActual.types';
import { GenerateDueRecurringJournals } from '@/modules/EE/RecurringJournals/commands/GenerateDueRecurringJournals.service';
import { GenerateRecurringJournal } from '@/modules/EE/RecurringJournals/commands/GenerateRecurringJournal.service';
import { RecurringJournal } from '@/modules/EE/RecurringJournals/models/RecurringJournal';
import { RecurringJournalsApplication } from '@/modules/EE/RecurringJournals/RecurringJournals.application';
import { ImportAls } from '@/modules/Import/ImportALS';
import { GenerateDueRecurringInvoices } from '@/modules/RecurringInvoices/commands/GenerateDueRecurringInvoices.service';
import { GenerateRecurringInvoice } from '@/modules/RecurringInvoices/commands/GenerateRecurringInvoice.service';
import { CreateRecurringInvoiceDto } from '@/modules/RecurringInvoices/dtos/RecurringInvoice.dto';
import { RecurringInvoice } from '@/modules/RecurringInvoices/models/RecurringInvoice';
import { RecurringInvoicesApplication } from '@/modules/RecurringInvoices/RecurringInvoices.application';
import { TenancyContext } from '@/modules/Tenancy/TenancyContext.service';
import {
  EventTrackerService,
  type EventMessage,
} from '../EventTracker.service';
import { POSTHOG_PROVIDER } from '../PostHog.constants';
import { FeatureAdoptionEventsTracker } from './FeatureAdoptionEventsTracker';
import { PdfTemplateEventsTracker } from './PdfTemplateEventsTracker';
import { WorkflowEventsTracker } from './WorkflowEventsTracker';

/** Exercise real event subscriptions and commit handling with an in-memory capture client. */
describe('Feature adoption tracking', () => {
  const capture = jest.fn<void, [EventMessage]>();
  const context = new Map<string, number>();
  const withTransaction = jest.fn();
  const profiles = jest.fn().mockReturnValue({
    query: jest.fn().mockReturnThis(),
    findById: jest.fn().mockResolvedValue({}),
    patchAndFetchById: jest.fn(),
    modify: jest.fn().mockReturnThis(),
    orderBy: jest.fn().mockReturnThis(),
    limit: jest.fn().mockResolvedValue([{ id: 3 }]),
  });
  const table = jest.fn();
  const pauseRecurringInvoice = jest.fn();
  let moduleRef: TestingModule;
  let bus: EventEmitter2;

  /** Bind the real application commands and replace their database and queue dependencies. */
  beforeAll(async () => {
    moduleRef = await Test.createTestingModule({
      imports: [EventEmitterModule.forRoot()],
      providers: [
        FeatureAdoptionEventsTracker,
        PdfTemplateEventsTracker,
        WorkflowEventsTracker,
        EventTrackerService,
        BudgetVsActualApplication,
        RecurringInvoicesApplication,
        RecurringJournalsApplication,
        GenerateRecurringInvoice,
        GenerateRecurringJournal,
        GenerateDueRecurringInvoices,
        GenerateDueRecurringJournals,
        { provide: RecurringInvoice.name, useValue: profiles },
        { provide: RecurringJournal.name, useValue: profiles },
        ImportAls,
        { provide: POSTHOG_PROVIDER, useValue: { capture } },
        { provide: ClsService, useValue: context },
        {
          provide: TenancyContext,
          useValue: {
            getSystemUser: jest.fn().mockResolvedValue({ id: 11 }),
            getTenant: jest.fn().mockResolvedValue({ id: 22 }),
            getTenantJobPayload: jest.fn().mockResolvedValue({}),
            getTenantMetadata: jest.fn().mockResolvedValue({ tenantId: 33 }),
          },
        },
      ],
    })
      .useMocker(
        /** Supply only operations exercised by the application services. */
        () => ({
          table,
          withTransaction,
          csv: jest.fn().mockResolvedValue('private data'),
          pauseRecurringInvoice,
          createRecurringInvoice: jest.fn().mockResolvedValue({ id: 3 }),
          accessible: jest.fn().mockResolvedValue(true),
          resumeRecurringJournal: jest.fn().mockResolvedValue({ id: 2 }),
          enqueueTenant: jest.fn(),
        }),
      )
      .compile();
    await moduleRef.init();
    bus = moduleRef.get(EventEmitter2);
  });

  /** Start each request with only its authenticated user context. */
  beforeEach(() => {
    context.clear();
    context.set('userId', 11);
  });

  /** Discard captures and occurrence simulations between workflows. */
  afterEach(() => {
    jest.restoreAllMocks();
    jest.clearAllMocks();
  });

  /** Release the registered listeners. */
  afterAll(() => moduleRef.close());

  /** Flush deferred captures and return the resulting names in order. */
  async function capturedEvents() {
    await setImmediate();
    return capture.mock.calls.map(
      /** Extract the name alone for assertions about counts and ordering. */
      ([message]) => message.event,
    );
  }

  /** Draft saves and edits to previously published adjustments must not inflate publication counts. */
  it('counts only initial adjustment publications and deliveries', async () => {
    const draft = { description: 'private' };
    const published = { ...draft, publishedAt: '2026-01-01' };
    await bus.emitAsync(events.inventoryAdjustment.onQuickCreated, {
      inventoryAdjustment: draft,
    });
    await bus.emitAsync(events.inventoryAdjustment.onQuickCreated, {
      inventoryAdjustment: published,
    });
    await bus.emitAsync(events.inventoryAdjustment.onEdited, {
      inventoryAdjustment: published,
      oldInventoryAdjustment: published,
    });
    await bus.emitAsync(events.inventoryAdjustment.onEdited, {
      inventoryAdjustment: published,
      oldInventoryAdjustment: draft,
    });
    await bus.emitAsync(events.inventoryAdjustment.onPublished, {
      inventoryAdjustment: published,
      oldInventoryAdjustment: draft,
    });
    await bus.emitAsync(events.warehouse.onActivated, {
      primaryWarehouse: 'private',
    });
    const delivered = {
      warehouseTransfer: { transferDeliveredAt: new Date() },
    };
    await bus.emitAsync(events.warehouseTransfer.onCreated, {
      warehouseTransfer: {},
    });
    await bus.emitAsync(events.warehouseTransfer.onCreated, delivered);
    await bus.emitAsync(events.warehouseTransfer.onTransferred, delivered);
    expect(await capturedEvents()).toEqual([
      'Inventory adjustment published',
      'Inventory adjustment published',
      'Inventory adjustment published',
      'Warehouse activated',
      'Warehouse transfer completed',
      'Warehouse transfer completed',
    ]);
    expect(JSON.stringify(capture.mock.calls)).not.toContain('private');
  });

  /** A failed bulk save must not leave phantom batches or template changes. */
  it('honors rollback and distinguishes design changes from renames', async () => {
    const trx = { executionPromise: Promise.reject(new Error('rollback')) };
    await bus.emitAsync(batchEvents.onCreated, { trx });
    await bus.emitAsync(events.pdfTemplate.onCreated, {
      trx,
      customized: true,
    });
    await bus.emitAsync(batchEvents.onCreated, { batch: 'private' });
    await bus.emitAsync(events.pdfTemplate.onEdited, { customized: false });
    await bus.emitAsync(events.pdfTemplate.onEdited, { customized: true });
    expect(await capturedEvents()).toEqual([
      'Batch created',
      'PDF template edited',
      'PDF template edited',
      'Template customized',
    ]);
  });

  /** Creating a budget and rendering an interactive report are independent of exports. */
  it('excludes budget entries, unsuccessful views and exports', async () => {
    const report = moduleRef.get(BudgetVsActualApplication);
    const query = { budgetId: 31 } as IBudgetVsActualQuery;
    await bus.emitAsync(budgetEvents.onCreated, {
      budget: { budgetType: 'balance_sheet', entries: ['private'] },
    });
    await setImmediate();
    table.mockRejectedValueOnce(new Error('failed')).mockResolvedValueOnce({});
    await expect(report.table(query)).rejects.toThrow('failed');
    await report.csv(query);
    await report.table(query);
    expect(await capturedEvents()).toEqual([
      'Budget created',
      'Budget vs actual viewed',
    ]);
    expect(capture.mock.calls[0][0].properties.budgetType).toBe(
      'balance_sheet',
    );
    expect(JSON.stringify(capture.mock.calls)).not.toContain('private');
  });

  /** The manual commands publish events after the corresponding services succeed. */
  it('attributes manual schedule changes to the signed-in user only on success', async () => {
    const invoices = moduleRef.get(RecurringInvoicesApplication);
    const journals = moduleRef.get(RecurringJournalsApplication);
    await invoices.createRecurringInvoice(new CreateRecurringInvoiceDto());
    pauseRecurringInvoice
      .mockRejectedValueOnce(new Error('paused'))
      .mockResolvedValueOnce({ id: 3 });
    await expect(invoices.pauseRecurringInvoice(3)).rejects.toThrow('paused');
    await invoices.pauseRecurringInvoice(3);
    await journals.resumeRecurringJournal(2);
    expect(await capturedEvents()).toEqual([
      'Recurring schedule created',
      'Recurring schedule paused',
      'Recurring schedule resumed',
    ]);
    expect(capture.mock.calls[0][0].distinctId).toBe('tenant-22-user-11');
    expect(capture.mock.calls[2][0].properties).toMatchObject({
      transactionType: 'journal',
      source: 'manual',
    });
  });

  /** Repeated failures must only count a pause when the profile first changes state. */
  it('counts a scheduler pause once and never sends its error details', async () => {
    jest.spyOn(Logger.prototype, 'error').mockImplementation(jest.fn());
    const scheduler = moduleRef.get(GenerateDueRecurringInvoices);
    const profile = profiles();
    profile.findById
      .mockResolvedValueOnce({ failureCount: 4, status: 'active' })
      .mockResolvedValueOnce({ failureCount: 5, status: 'paused' });
    profile.patchAndFetchById.mockResolvedValue({ status: 'paused' });
    withTransaction
      .mockRejectedValueOnce(new Error('private'))
      .mockRejectedValueOnce(new Error('private'));
    await scheduler.generateDueInvoices();
    await scheduler.generateDueInvoices();
    expect(await capturedEvents()).toEqual(['Recurring schedule paused']);
    expect(capture.mock.calls[0][0].properties.source).toBe('automation');
    expect(JSON.stringify(capture.mock.calls)).not.toContain('private');
  });

  /** Retrying a processed occurrence advances the schedule without another generation. */
  it('attributes fresh occurrences to the workspace instead of the queue user', async () => {
    const journals = moduleRef.get(GenerateRecurringJournal);
    withTransaction
      .mockResolvedValueOnce({ generated: false })
      .mockResolvedValueOnce({ generated: true, invoiceId: 1 })
      .mockResolvedValueOnce(null);
    jest
      .spyOn(journals, 'generateScheduledOccurrence')
      .mockResolvedValueOnce({ generated: true, manualJournalId: 2 })
      .mockResolvedValueOnce(null);
    await moduleRef.get(GenerateDueRecurringInvoices).generateDueInvoices();
    context.delete('systemActorTenantId');
    await moduleRef.get(GenerateDueRecurringJournals).generateDueJournals();
    expect(await capturedEvents()).toEqual([
      'Recurring transaction generated',
      'Recurring transaction generated',
    ]);
    expect(capture.mock.calls[0][0].distinctId).toBe('tenant-33-system');
    expect(capture.mock.calls[1][0].distinctId).toBe('tenant-33-system');
    expect(capture.mock.calls[0][0].properties).toMatchObject({
      transactionType: 'invoice',
      source: 'automation',
    });
    expect(capture.mock.calls[1][0].properties).toMatchObject({
      transactionType: 'journal',
      source: 'automation',
    });
  });
});
