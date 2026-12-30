import {
  createApiFetcher,
  fetchCreditNotePdf,
  fetchGetPaymentLinkInvoicePdf,
  fetchPaymentReceivedPdf,
  fetchSaleInvoicePdf,
  toPdfDocument,
  type ApiFetcher,
} from '@bigcapital/sdk-ts';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request = require('supertest');
import { CreditNotesController } from '../CreditNotes/CreditNotes.controller';
import { PaymentLinksController } from '../PaymentLinks/PaymentLinks.controller';
import { PaymentReceivesController } from '../PaymentReceived/PaymentsReceived.controller';
import { AuthorizationGuard } from '../Roles/Authorization.guard';
import { PermissionGuard } from '../Roles/Permission.guard';
import { SaleInvoicesController } from '../SaleInvoices/SaleInvoices.controller';

/** Exercises PDF headers and binary downloads through Node, Express and the SDK. */
describe('Document PDF downloads', () => {
  let app: INestApplication;
  let fetcher: ApiFetcher;
  const pdf = Buffer.from('%PDF-1.4\n%\xff\xfe', 'latin1');
  const invoice = jest.fn().mockResolvedValue([pdf, 'Invoice-فاتورة-001']);

  /** Serve the real controllers with pre-rendered PDF data. */
  beforeAll(async () => {
    const authorized = { canActivate: jest.fn().mockReturnValue(true) };
    const module = await Test.createTestingModule({
      controllers: [
        SaleInvoicesController,
        CreditNotesController,
        PaymentReceivesController,
        PaymentLinksController,
      ],
    })
      .overrideGuard(AuthorizationGuard)
      .useValue(authorized)
      .overrideGuard(PermissionGuard)
      .useValue(authorized)
      .useMocker(
        /** Supply document numbers in the same format as the PDF services. */
        () => ({
          saleInvoicePdf: invoice,
          getCreditNotePdf: jest
            .fn()
            .mockResolvedValue([pdf, 'Credit-退款-002']),
          getPaymentReceivePdf: jest
            .fn()
            .mockResolvedValue([pdf, 'Payment-Платёж-003']),
          getPaymentLinkInvoicePdf: invoice,
        }),
      )
      .compile();
    app = module.createNestApplication();
    app.setGlobalPrefix('api');
    await app.listen(0, '127.0.0.1');
    fetcher = createApiFetcher({ baseUrl: await app.getUrl() });
  });

  /** Close the local HTTP listener after all downloads finish. */
  afterAll(() => app.close());

  it.each([
    ['Invoice-فاتورة-001.pdf', fetchSaleInvoicePdf],
    ['Credit-退款-002', fetchCreditNotePdf],
    ['Payment-Платёж-003', fetchPaymentReceivedPdf],
  ] as const)(
    'preserves the filename and PDF bytes for %s',
    /** Read the same blob and filename used by the preview dialog. */
    async (filename, download) => {
      const document = await download(fetcher, 1);
      expect(document.filename).toBe(filename);
      expect(document.blob.type).toBe('application/pdf');
      expect(Buffer.from(await document.blob.arrayBuffer())).toEqual(pdf);
    },
  );

  /** Payment links return the PDF blob directly. */
  it('downloads the same PDF through a payment link', async () => {
    const blob = await fetchGetPaymentLinkInvoicePdf(fetcher, 'link');
    expect(Buffer.from(await blob.arrayBuffer())).toEqual(pdf);
  });

  /** Keep the original header for ordinary invoice numbers. */
  it('keeps ASCII filenames unchanged', async () => {
    invoice.mockResolvedValueOnce([pdf, 'Invoice-001']);
    await request(app.getHttpServer())
      .get('/api/sale-invoices/1')
      .set('Accept', 'application/pdf')
      .expect(200)
      .expect('Content-Disposition', 'attachment; filename="Invoice-001.pdf"');
  });

  /** Verify the fallback and encoded value independently of the SDK parser. */
  it('keeps special characters out of the header syntax', async () => {
    invoice.mockResolvedValueOnce([pdf, 'Invoice-票"(*)\'\r\n']);
    await request(app.getHttpServer())
      .get('/api/sale-invoices/1')
      .set('Accept', 'application/pdf')
      .expect(200)
      .expect(
        'Content-Disposition',
        `attachment; filename="Invoice-__(*)'__.pdf"; filename*=UTF-8''Invoice-%E7%A5%A8%22%28%2A%29%27__.pdf`,
      );
  });

  /** Older servers and malformed UTF-8 parameters still allow the PDF to open. */
  it('uses the fallback when the encoded filename is invalid', () => {
    const headers = new Headers({
      'Content-Disposition': `attachment; filename="Invoice.pdf"; filename*=UTF-8''%FF.pdf`,
    });
    const document = toPdfDocument({
      headers,
      data: new Blob(),
      url: '',
      ok: true,
      status: 200,
      statusText: 'OK',
    });
    expect(document.filename).toBe('Invoice.pdf');
  });
});
