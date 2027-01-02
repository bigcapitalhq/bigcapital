import { EventEmitter2 } from '@nestjs/event-emitter';
import { Test, TestingModule } from '@nestjs/testing';
import { ClsService } from 'nestjs-cls';
import { events } from '@/common/events/events';
import { ChromiumlyTenancy } from '@/modules/ChromiumlyTenancy/ChromiumlyTenancy.service';
import { FeaturesManager } from '@/modules/Features/FeaturesManager';
import { MailTenancy } from '@/modules/MailTenancy/MailTenancy.service';
import { GetPaymentLinkInvoicePdf } from '@/modules/PaymentLinks/GetPaymentLinkInvoicePdf';
import { PaymentLink } from '@/modules/PaymentLinks/models/PaymentLink';
import { TenantModel } from '@/modules/System/models/TenantModel';
import { TransformerInjectable } from '@/modules/Transformer/TransformerInjectable.service';
import { CommandSaleInvoiceValidators } from './commands/CommandSaleInvoiceValidators.service';
import { SendSaleInvoiceMail } from './commands/SendSaleInvoiceMail';
import { SaleInvoice } from './models/SaleInvoice';
import { GetSaleInvoice } from './queries/GetSaleInvoice.service';
import { SaleInvoicePdf } from './queries/SaleInvoicePdf.service';
import { SaleInvoicePdfTemplate } from './queries/SaleInvoicePdfTemplate.service';
import { SaleInvoiceApplication } from './SaleInvoices.application';

jest.mock('./queries/attachInvoiceSalesChannels');
jest.mock(
  '@bigcapital/email-components',
  /**
   * Mail content is supplied directly in the attachment test.
   */
  () => ({}),
);
jest.mock(
  '@bigcapital/pdf-templates',
  /**
   * Keep the real invoice lookup and PDF pipeline without loading the renderer.
   */
  () => ({
    renderInvoicePaperTemplateHtml: jest.fn().mockReturnValue('<html/>'),
  }),
);

/** Checks invoice view events across user requests, internal reads and mail attachments. */
describe('Sale invoice view events', () => {
  let moduleRef: TestingModule;
  let app: SaleInvoiceApplication;
  const invoice = {
    id: 42,
    invoiceNo: '42',
    pdfTemplateId: 3,
    entries: [],
    taxes: [],
    customer: {},
  };
  const content = Buffer.from('pdf');
  const convertHtmlContent = jest.fn().mockResolvedValue(content);
  const emitAsync = jest.fn();
  const send = jest.fn();
  const mailOptions = {
    from: [],
    to: [],
    subject: '',
    message: '',
    toOptions: [],
    fromOptions: [],
    attachInvoice: true,
  };

  /** Exercise the real request and rendering services with in-memory data. */
  beforeAll(async () => {
    const record = {
      ...invoice,
      findById: jest.fn().mockReturnThis(),
      withGraphFetched: jest.fn().mockReturnThis(),
    };
    const model = { query: jest.fn().mockReturnValue(record), knex: jest.fn() };
    const link = {
      findOne: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
      throwIfNotFound: jest.fn().mockResolvedValue({
        resourceId: invoice.id,
        tenantId: 1,
        publicity: 'public',
      }),
    };
    const tenant = {
      findById: jest.fn().mockResolvedValue({ organizationId: 'org' }),
    };
    moduleRef = await Test.createTestingModule({
      providers: [
        SaleInvoiceApplication,
        GetSaleInvoice,
        SaleInvoicePdf,
        SendSaleInvoiceMail,
        GetPaymentLinkInvoicePdf,
        { provide: EventEmitter2, useValue: { emitAsync } },
        {
          provide: SaleInvoice.name,
          useValue: jest.fn().mockReturnValue(model),
        },
        {
          provide: PaymentLink.name,
          useValue: { query: jest.fn().mockReturnValue(link) },
        },
        {
          provide: TenantModel.name,
          useValue: { query: jest.fn().mockReturnValue(tenant) },
        },
        { provide: ClsService, useValue: { get: jest.fn(), set: jest.fn() } },
        {
          provide: TransformerInjectable,
          useValue: { transform: jest.fn().mockResolvedValue(invoice) },
        },
        {
          provide: CommandSaleInvoiceValidators,
          useValue: { validateInvoiceExistance: jest.fn() },
        },
        { provide: FeaturesManager, useValue: { accessible: jest.fn() } },
        {
          provide: SaleInvoicePdfTemplate,
          useValue: {
            getInvoicePdfTemplate: jest
              .fn()
              .mockResolvedValue({ attributes: {} }),
          },
        },
        { provide: ChromiumlyTenancy, useValue: { convertHtmlContent } },
        { provide: MailTenancy, useValue: { send } },
      ],
    })
      .useMocker(
        /**
         * Ignore dependencies used only by unrelated invoice commands.
         */
        () => ({}),
      )
      .compile();
    app = moduleRef.get(SaleInvoiceApplication);
  });

  /** Keep event counts independent between requests. */
  afterEach(() => {
    jest.restoreAllMocks();
    jest.clearAllMocks();
  });

  /** Release the test module. */
  afterAll(async () => {
    await moduleRef.close();
  });

  it.each(['getSaleInvoice', 'saleInvoiceHtml'] as const)(
    'counts one invoice view for %s',
    /**
     * Both invoice formats count only once per explicit request.
     */
    async (method) => {
      await app[method](invoice.id);
      expect(emitAsync).toHaveBeenCalledTimes(1);
      expect(emitAsync).toHaveBeenCalledWith(events.saleInvoice.onViewed, {
        saleInvoiceId: invoice.id,
      });
    },
  );

  /** The intermediate HTML and invoice lookup should never count as separate views. */
  it('counts one PDF view per direct or payment link download', async () => {
    const link = moduleRef.get(GetPaymentLinkInvoicePdf);
    await expect(app.saleInvoicePdf(invoice.id)).resolves.toEqual([
      content,
      'Invoice-42',
    ]);
    expect(emitAsync).toHaveBeenCalledTimes(1);
    await expect(link.getPaymentLinkInvoicePdf('link')).resolves.toEqual([
      content,
      'Invoice-42',
    ]);
    expect(emitAsync.mock.calls).toEqual([
      [events.saleInvoice.onPdfViewed, { saleInvoiceId: invoice.id }],
      [events.saleInvoice.onPdfViewed, { saleInvoiceId: invoice.id }],
    ]);
  });

  /** Generating and attaching the PDF should emit only the normal mail lifecycle events. */
  it('keeps internal invoice lookups and mail attachments out of view counts', async () => {
    await moduleRef.get(GetSaleInvoice).getSaleInvoice(invoice.id);
    const mail = moduleRef.get(SendSaleInvoiceMail);
    jest.spyOn(mail, 'getFormattedMailOptions').mockResolvedValue(mailOptions);
    await mail.sendMail(invoice.id, { attachInvoice: true });
    expect(send).toHaveBeenCalledWith(expect.anything(), [
      { content, filename: 'Invoice-42.pdf' },
    ]);
    expect(emitAsync.mock.calls).toEqual([
      [events.saleInvoice.onMailSend, expect.anything()],
      [events.saleInvoice.onMailSent, expect.anything()],
    ]);
  });

  /** A rejected email must never trigger the event that posts a draft invoice. */
  it('omits the mail sent event when delivery fails', async () => {
    const mail = moduleRef.get(SendSaleInvoiceMail);
    jest.spyOn(mail, 'getFormattedMailOptions').mockResolvedValue(mailOptions);
    jest.spyOn(console, 'error').mockReturnValue(undefined);
    send.mockRejectedValueOnce(new Error('Delivery rejected'));

    await expect(mail.sendMail(invoice.id, {})).rejects.toThrow(
      'Delivery rejected',
    );
    expect(emitAsync.mock.calls).toEqual([
      [events.saleInvoice.onMailSend, expect.anything()],
    ]);
  });

  /** A failed download must never produce either kind of view. */
  it('does not count a failed render', async () => {
    convertHtmlContent.mockRejectedValueOnce(new Error('Failed conversion'));
    await expect(app.saleInvoicePdf(invoice.id)).rejects.toThrow(
      'Failed conversion',
    );
    expect(emitAsync).not.toHaveBeenCalled();
  });
});
