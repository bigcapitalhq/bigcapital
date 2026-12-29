import {
  BadRequestException,
  type INestApplication,
  NotFoundException,
} from '@nestjs/common';
import { EventEmitter2, EventEmitterModule } from '@nestjs/event-emitter';
import { Test } from '@nestjs/testing';
import request = require('supertest');
import { events } from '@/common/events/events';
import { ServiceErrorFilter } from '@/common/filters/service-error.filter';
import { ServiceError } from '../Items/ServiceError';
import { ERRORS as SUBSCRIPTION_ERRORS } from '../Subscription/types';
import { ImportableService } from './decorators/Import.decorator';
import { ImportController } from './Import.controller';
import { ImportResourceApplication } from './ImportResourceApplication';

@ImportableService({ name: 'Customer' })
class TestCustomerImportable {}

/** Exercise failure tracking at the HTTP boundary, including multipart validation. */
describe('Import failure events', () => {
  let app: INestApplication;
  const importId = '1721861916000-427';
  const failed = jest.fn();
  const imports = {
    import: jest.fn(),
    mapping: jest.fn(),
    preview: jest.fn(),
    process: jest.fn(),
    sample: jest.fn(),
    importMeta: jest.fn(),
  };

  /** Use the production controller, file interceptor and service error responses. */
  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [EventEmitterModule.forRoot()],
      controllers: [ImportController],
      providers: [
        TestCustomerImportable,
        { provide: ImportResourceApplication, useValue: imports },
      ],
    }).compile();
    app = moduleRef.createNestApplication();
    app.useGlobalFilters(new ServiceErrorFilter());
    await app.init();
    app.get(EventEmitter2).on(events.import.onFailed, failed);
  });

  /** Keep the observed failures independent across requests. */
  afterEach(() => {
    jest.clearAllMocks();
  });

  /** Release the test application and its event listeners. */
  afterAll(() => app.close());

  it.each([
    { resource: 'customers', expected: { resource: 'Customer' } },
    { resource: 'private spreadsheet title', expected: {} },
  ])(
    'counts a rejected upload for "$resource" once and only includes registered resource names',
    /**
     * Invalid MIME types are rejected before the controller can call the upload service.
     */
    async ({ resource, expected }) => {
      const response = await request(app.getHttpServer())
        .post('/import/file')
        .field('resource', resource)
        .field('params', JSON.stringify({ accountId: 45 }))
        .attach('file', Buffer.from('private contents'), {
          filename: 'private.pdf',
          contentType: 'application/pdf',
        })
        .expect(400);

      expect(response.body.errors[0].type).toBe(
        'IMPORTED_FILE_EXTENSION_INVALID',
      );
      expect(imports.import).not.toHaveBeenCalled();
      expect(failed.mock.calls).toEqual([
        [
          {
            stage: 'upload',
            errorCode: 'IMPORTED_FILE_EXTENSION_INVALID',
            ...expected,
          },
        ],
      ]);
    },
  );

  it.each([
    { stage: 'mapping', endpoint: 'mapping', action: imports.mapping },
    { stage: 'preview', endpoint: 'preview', action: imports.preview },
    { stage: 'commit', endpoint: 'import', action: imports.process },
  ])(
    'preserves the $stage error response and only publishes safe fields',
    /**
     * Check both the original HTTP error and the complete event payload.
     */
    async ({ stage, endpoint, action }) => {
      const message = 'Private value from the spreadsheet';
      action.mockRejectedValueOnce(new BadRequestException(message));
      const client = request(app.getHttpServer());
      const path = `/import/${importId}/${endpoint}`;
      const operation =
        stage === 'preview'
          ? client.get(path)
          : client.post(path).send({ mapping: [{ from: 'Private column' }] });
      const response = await operation.expect(400);

      expect(response.body.message).toBe(message);
      expect(failed.mock.calls).toEqual([
        [{ stage, errorCode: 'BAD_REQUEST', importId }],
      ]);
    },
  );

  /** Read-only setup requests are separate from attempts to import data. */
  it('excludes sample and metadata errors from import failures', async () => {
    imports.sample.mockRejectedValueOnce(new NotFoundException());
    imports.importMeta.mockRejectedValueOnce(new NotFoundException());
    const client = request(app.getHttpServer());
    await client.get('/import/sample').expect(404);
    await client.get(`/import/${importId}`).expect(404);
    expect(failed).not.toHaveBeenCalled();
  });

  /** Unknown exception types and untrusted URL segments cannot become analytics labels. */
  it('redacts unexpected service errors and invalid import identifiers', async () => {
    imports.preview.mockRejectedValueOnce(
      new ServiceError('PRIVATE_VALUE', 'Private record details'),
    );
    await request(app.getHttpServer())
      .get('/import/private.csv/preview')
      .expect(400);
    expect(failed.mock.calls).toEqual([
      [{ stage: 'preview', errorCode: 'UNKNOWN_ERROR' }],
    ]);
  });

  /** Allowance errors occur after row validation but before a commit can succeed. */
  it('recognizes a transaction limit without publishing allowance details', async () => {
    imports.process.mockRejectedValueOnce(
      new BadRequestException({
        errors: [
          {
            type: SUBSCRIPTION_ERRORS.TRANSACTION_LIMIT_REACHED,
            payload: { requested: 44 },
          },
        ],
      }),
    );
    await request(app.getHttpServer())
      .post(`/import/${importId}/import`)
      .expect(400);
    expect(failed.mock.calls).toEqual([
      [{ stage: 'commit', errorCode: 'TRANSACTION_LIMIT_REACHED', importId }],
    ]);
  });
});
