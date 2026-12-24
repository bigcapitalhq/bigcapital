import {
  BadRequestException,
  Controller,
  Get,
  type INestApplication,
  Param,
  Res,
} from '@nestjs/common';
import { APP_INTERCEPTOR } from '@nestjs/core';
import { EventEmitter2, EventEmitterModule } from '@nestjs/event-emitter';
import { Test } from '@nestjs/testing';
import type { Response } from 'express';
import request = require('supertest');
import { WORKFLOW_EVENT } from '@/modules/EventsTracker/workflow-events';
import { ReportExportInterceptor } from './ReportExport.interceptor';

@Controller('/reports/balance-sheet')
class ReportController {
  /** Exercise the content types returned by the real report controllers. */
  @Get(':format')
  getReport(
    @Param('format') format: string,
    @Res({ passthrough: true }) res: Response,
  ) {
    if (format === 'error') throw new BadRequestException();
    if (format === 'json') return { result: [] };
    if (format === 'legacy') res.type('application/vnd.openxmlformats');
    else res.attachment('private.' + format);
    res.send(Buffer.from('private contents'));
  }
}

@Controller('documents')
class DocumentController {
  /** Serve a spreadsheet outside the financial reports module. */
  @Get()
  download(@Res() res: Response) {
    res.attachment('other.csv').send('other');
  }
}

/** Exercise the global interceptor against real Nest and Express responses. */
describe('Report exports', () => {
  let app: INestApplication;
  const capture = jest.fn();

  /** Register the interceptor and capture its curated workflow payload. */
  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [EventEmitterModule.forRoot()],
      controllers: [ReportController, DocumentController],
      providers: [
        { provide: APP_INTERCEPTOR, useClass: ReportExportInterceptor },
      ],
    }).compile();
    app = moduleRef.createNestApplication();
    await app.init();
    app.get(EventEmitter2).on(WORKFLOW_EVENT, capture);
  });

  /** Keep captured requests isolated. */
  afterEach(() => {
    capture.mockClear();
  });

  /** Release the test application. */
  afterAll(() => app.close());

  it.each([
    ['csv', 'csv'],
    ['xlsx', 'xlsx'],
    ['legacy', 'xlsx'],
  ])(
    'identifies the %s response without including request filters or filenames',
    /** Verify the complete payload using each supported response MIME type. */
    async (type, format) => {
      await request(app.getHttpServer())
        .get('/reports/balance-sheet/' + type)
        .query({ search: 'private' })
        .expect(200);
      expect(capture.mock.calls).toEqual([
        [
          {
            event: 'Report exported',
            properties: { report: 'balance-sheet', format },
          },
        ],
      ]);
    },
  );

  /** Ignore ordinary report reads, PDF previews, failures and unrelated downloads. */
  it('does not infer an export from request headers or file extensions', async () => {
    const client = request(app.getHttpServer());
    await client
      .get('/reports/balance-sheet/json')
      .set('Accept', 'application/csv')
      .expect(200);
    await client.get('/reports/balance-sheet/error').expect(400);
    await client.get('/reports/balance-sheet/pdf').expect(200);
    await client.get('/documents').expect(200);
    expect(capture).not.toHaveBeenCalled();
  });
});
