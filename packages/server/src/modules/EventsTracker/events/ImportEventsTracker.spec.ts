import { Module } from '@nestjs/common';
import { EventEmitter2, EventEmitterModule } from '@nestjs/event-emitter';
import { Test, type TestingModule } from '@nestjs/testing';
import { ClsModule, ClsService } from 'nestjs-cls';
import { setImmediate } from 'node:timers/promises';
import { events } from '@/common/events/events';
import { ImportContextModule } from '@/modules/Import/ImportContext.module';
import { ImportFileMapping } from '@/modules/Import/ImportFileMapping';
import { ImportFilePreview } from '@/modules/Import/ImportFilePreview';
import { ImportFileProcess } from '@/modules/Import/ImportFileProcess';
import { ImportFileProcessCommit } from '@/modules/Import/ImportFileProcessCommit';
import { ImportFileUploadService } from '@/modules/Import/ImportFileUpload';
import { ImportResourceApplication } from '@/modules/Import/ImportResourceApplication';
import { ImportModel } from '@/modules/Import/models/Import';
import { ResourceService } from '@/modules/Resource/ResourceService';
import { TenancyModule } from '@/modules/Tenancy/Tenancy.module';
import { TenancyContext } from '@/modules/Tenancy/TenancyContext.service';
import { TENANCY_DB_CONNECTION } from '@/modules/Tenancy/TenancyDB/TenancyDB.constants';
import { UnitOfWork } from '@/modules/Tenancy/TenancyDB/UnitOfWork.service';
import { EventTrackerModule } from '../EventTracker.module';
import { POSTHOG_PROVIDER } from '../PostHog.constants';

@Module({
  providers: [
    {
      provide: TenancyContext,
      useValue: {
        getTenant: jest.fn().mockResolvedValue({ id: 22 }),
        getSystemUser: jest.fn().mockResolvedValue({ id: 11 }),
      },
    },
  ],
  exports: [TenancyContext],
})
class TestTenancyModule {}

/** Verify that the registered listeners report only file-level activity and safe counts. */
describe('Import tracking', () => {
  const capture = jest.fn();
  const rollback = jest.fn();
  const processFile = jest.fn();
  const withTransaction = jest.fn();
  const saveMapping = jest.fn();
  const importId = '1740000000000-123456';
  const resource = 'Customer';
  const file = { importId, resource };
  const params = { accountId: 42, batch: 'private' };
  const mapping = [{ from: 'Private header', to: 'displayName' }];
  const upload = {
    import: file,
    sheetColumns: ['Private header', 'Notes'],
    resourceColumns: [],
  };
  const meta = {
    resource,
    totalCount: 3,
    createdCount: 2,
    skippedCount: 1,
    errorsCount: 1,
    unmappedColumnsCount: 1,
    errors: [{ errorMessage: 'private', uniqueValue: 'name@example.com' }],
    unmappedColumns: ['Notes'],
  };
  let moduleRef: TestingModule;
  let app: ImportResourceApplication;
  let emitter: EventEmitter2;

  /** Exercise the import services, preview scope and listeners with isolated file and database access. */
  beforeAll(async () => {
    moduleRef = await Test.createTestingModule({
      imports: [
        ClsModule.forRoot({ global: true }),
        EventEmitterModule.forRoot(),
        ImportContextModule,
        EventTrackerModule,
      ],
      providers: [
        ImportResourceApplication,
        ImportFileUploadService,
        ImportFileMapping,
        ImportFilePreview,
        ImportFileProcessCommit,
        {
          provide: ResourceService,
          useValue: {
            getResourceFields2: jest
              .fn()
              .mockResolvedValue({ displayName: {} }),
            getResourceImportableFields: jest
              .fn()
              .mockReturnValue({ displayName: {} }),
          },
        },
        {
          provide: ImportModel.name,
          useValue: {
            query: jest.fn().mockReturnValue({
              findOne: jest.fn().mockReturnThis(),
              throwIfNotFound: jest.fn().mockResolvedValue({
                ...file,
                id: 1,
                columnsParsed: upload.sheetColumns,
              }),
              findById: jest.fn().mockReturnThis(),
              patch: saveMapping,
            }),
          },
        },
        { provide: ImportFileProcess, useValue: { import: processFile } },
        { provide: UnitOfWork, useValue: { withTransaction } },
        {
          provide: TENANCY_DB_CONNECTION,
          useValue: jest.fn().mockReturnValue({
            transaction: jest.fn().mockResolvedValue({ rollback }),
          }),
        },
      ],
    })
      .overrideModule(TenancyModule)
      .useModule(TestTenancyModule)
      .overrideProvider(POSTHOG_PROVIDER)
      .useValue({ capture })
      .useMocker(
        /**
         * File parsing, sample downloads and metadata lookups are outside this flow.
         */
        () => ({}),
      )
      .compile();
    await moduleRef.init();
    jest
      .spyOn(moduleRef.get(ImportFileUploadService), 'importUnhandled')
      .mockResolvedValue(upload);
    app = moduleRef.get(ImportResourceApplication);
    emitter = moduleRef.get(EventEmitter2);
  });

  /** Reset captured calls between workflows. */
  afterEach(() => {
    jest.clearAllMocks();
  });

  /** Release the event listeners. */
  afterAll(async () => {
    jest.restoreAllMocks();
    await moduleRef.close();
  });

  /**
   * Run the workflow in an authenticated workspace and flush asynchronous captures.
   */
  async function run(work: () => Promise<void>) {
    const cls = moduleRef.get(ClsService);
    await cls.run(
      /**
       * Bind the authenticated actor for the import.
       */
      async () => {
        cls.set('userId', 11);
        await work();
        await setImmediate();
      },
    );
  }

  /** Only a fresh commit publishes the existing domain event, even when the response is replayed. */
  it('tracks the file through preview and one commit without sending file or row data', async () => {
    processFile.mockImplementationOnce(
      /**
       * Real previews run resource creation handlers inside a rolled-back transaction.
       */
      async () => {
        await emitter.emitAsync(events.customers.onCreated, {});
        return { meta, params };
      },
    );
    withTransaction
      .mockResolvedValueOnce({ meta, event: { importId, meta, params } })
      .mockResolvedValueOnce({ meta });

    await run(
      /**
       * Exercise all successful stages, including the cached result on retry.
       */
      async () => {
        await expect(
          app.import('customers', importId, params, 'csv'),
        ).resolves.toBe(upload);
        await app.mapping(importId, mapping);
        await expect(app.preview(importId)).resolves.toBe(meta);
        await app.process(importId);
        await app.process(importId);
      },
    );
    expect(rollback).toHaveBeenCalledTimes(1);
    expect(capture).toHaveBeenCalledTimes(4);
    const importKey = capture.mock.calls[0][0].properties.importKey;
    expect(importKey).toMatch(/^[a-f0-9-]{36}$/);
    const identity = { tenantId: 22, userId: 11, resource, importKey };
    const counts = {
      totalCount: 3,
      skippedCount: 1,
      errorsCount: 1,
      unmappedColumnsCount: 1,
    };
    const distinctId = 'tenant-22-user-11';
    expect(capture.mock.calls).toEqual([
      [
        {
          event: 'Import file uploaded',
          distinctId,
          groups: { organization: '22' },
          properties: { ...identity, format: 'csv', columnCount: 2 },
        },
      ],
      [
        {
          event: 'Import columns mapped',
          distinctId,
          groups: { organization: '22' },
          properties: { ...identity, mappedColumnsCount: 1 },
        },
      ],
      [
        {
          event: 'Import previewed',
          distinctId,
          groups: { organization: '22' },
          uuid: expect.any(String),
          properties: { ...identity, ...counts, readyCount: 2 },
        },
      ],
      [
        {
          event: 'Import committed',
          distinctId,
          groups: { organization: '22' },
          properties: { ...identity, ...counts, createdCount: 2 },
        },
      ],
    ]);
  });

  /** Direct service calls must publish the same milestones without the application facade. */
  it('tracks upload, mapping and preview directly from their services', async () => {
    processFile.mockResolvedValueOnce({ meta, params });
    await run(
      /**
       * Call the services as an internal import workflow would.
       */
      async () => {
        await moduleRef
          .get(ImportFileUploadService)
          .import('customers', importId, params, 'xlsx');
        await moduleRef.get(ImportFileMapping).mapping(importId, mapping);
        await moduleRef.get(ImportFilePreview).preview(importId);
      },
    );
    expect(capture.mock.calls).toEqual([
      [
        expect.objectContaining({
          event: 'Import file uploaded',
          properties: expect.objectContaining({ format: 'xlsx' }),
        }),
      ],
      [expect.objectContaining({ event: 'Import columns mapped' })],
      [expect.objectContaining({ event: 'Import previewed' })],
    ]);
  });

  /** Only a saved mapping and a fully rolled-back preview can publish success. */
  it('skips success events when saving the mapping or rolling back the preview fails', async () => {
    saveMapping.mockRejectedValueOnce(new Error('mapping failed'));
    processFile.mockResolvedValueOnce({ meta, params });
    rollback.mockRejectedValueOnce(new Error('rollback failed'));
    await run(
      /**
       * Preserve the original errors for the request failure interceptor.
       */
      async () => {
        await expect(app.mapping(importId, mapping)).rejects.toThrow(
          'mapping failed',
        );
        await expect(app.preview(importId)).rejects.toThrow('rollback failed');
      },
    );
    expect(capture).not.toHaveBeenCalled();
  });

  /** Link a failed request to the file without sending exception details or the import ID. */
  it('identifies failed stages without capturing private data', async () => {
    await run(
      /**
       * Simulate a failed mapping and an early upload rejection.
       */
      async () => {
        await emitter.emitAsync(events.import.onFailed, {
          importId,
          stage: 'mapping',
          errorCode: 'INVALID_MAP_ATTRS',
          message: 'Private data',
          params,
          mapping,
        });
        await emitter.emitAsync(events.import.onFailed, {
          stage: 'upload',
          resource,
          errorCode: 'IMPORTED_SHEET_EMPTY',
        });
      },
    );
    const identity = { tenantId: 22, userId: 11 };
    const failure = {
      groups: { organization: '22' },
      event: 'Import failed',
      distinctId: 'tenant-22-user-11',
    };
    expect(capture.mock.calls).toEqual([
      [
        {
          ...failure,
          properties: {
            ...identity,
            stage: 'mapping',
            errorCode: 'INVALID_MAP_ATTRS',
            importKey: expect.stringMatching(/^[a-f0-9-]{36}$/),
          },
        },
      ],
      [
        {
          ...failure,
          properties: {
            ...identity,
            stage: 'upload',
            resource,
            errorCode: 'IMPORTED_SHEET_EMPTY',
          },
        },
      ],
    ]);
  });

  /** A background preview refetch must keep its capture ID until the result changes. */
  it('distinguishes a corrected preview from a repeat of the same result', async () => {
    const blocked = {
      ...meta,
      createdCount: 0,
      errorsCount: 3,
      skippedCount: 3,
    };
    processFile
      .mockResolvedValueOnce({ meta: blocked })
      .mockResolvedValueOnce({ meta: blocked })
      .mockResolvedValueOnce({ meta });
    await run(
      /**
       * Simulate a refetch and a correction to the mapping.
       */
      async () => {
        await app.preview(importId);
        await app.preview(importId);
        await app.preview(importId);
      },
    );
    const [[first], [refetch], [corrected]] = capture.mock.calls;
    expect(first.properties.readyCount).toBe(0);
    expect(first.uuid).toBe(refetch.uuid);
    expect(corrected.uuid).not.toBe(first.uuid);
  });
});
