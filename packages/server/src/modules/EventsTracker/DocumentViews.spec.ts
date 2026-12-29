import { EventEmitter2 } from '@nestjs/event-emitter';
import { events } from '@/common/events/events';
import { AcceptType } from '@/constants/accept-type';
import { CashflowController } from '../FinancialStatements/modules/CashFlowStatement/Cashflow.controller';
import { GetSaleEstimatePdf } from '../SaleEstimates/queries/GetSaleEstimatePdf';
import { GetCreditNotePdf } from '../CreditNotes/queries/GetCreditNotePdf.serivce';
import { SaleReceiptsPdfService } from '../SaleReceipts/queries/SaleReceiptsPdf.service';

jest.mock(
  '@bigcapital/pdf-templates',
  /** Stub the template bundle while exercising the real download methods. */
  () => ({}),
);

/** Verify that internal renders and failed requests do not inflate view counts. */
describe('Document view boundaries', () => {
  const bus = new EventEmitter2();
  const emit = jest.spyOn(bus, 'emitAsync');
  const model = jest.fn().mockReturnValue({
    query: jest
      .fn()
      .mockReturnValue({ findById: jest.fn().mockResolvedValue({}) }),
  });
  const renderer = {
    convertHtmlContent: jest.fn().mockResolvedValue(Buffer.from('pdf')),
  };

  /** Clear event counts between requests. */
  beforeEach(() => {
    emit.mockClear();
  });

  /** Internal rendering must leave view tracking to the public download and preview methods. */
  it('counts successful downloads and previews separately from attachments', async () => {
    const receipt = new SaleReceiptsPdfService(
      renderer as any,
      null,
      null,
      bus,
      model,
      null,
    );
    const credit = new GetCreditNotePdf(
      renderer as any,
      null,
      null,
      bus,
      model,
      null,
    );
    const estimate = new GetSaleEstimatePdf(
      renderer as any,
      null,
      null,
      bus,
      null,
      model,
    );
    jest.spyOn(receipt, 'saleReceiptHtml').mockResolvedValue('html');
    jest.spyOn(credit, 'getCreditNoteHtml').mockResolvedValue('html');
    jest.spyOn(estimate, 'saleEstimateHtml').mockResolvedValue('html');
    await receipt.saleReceiptPdf(1);
    await credit.getCreditNotePdf(2);
    await estimate.getSaleEstimatePdf(3);
    expect(emit).not.toHaveBeenCalled();
    await receipt.downloadSaleReceiptPdf(1);
    await credit.downloadCreditNotePdf(2);
    await estimate.downloadSaleEstimatePdf(3);
    await estimate.viewEstimateHtml(3);
    expect(emit.mock.calls).toEqual([
      [events.saleReceipt.onPdfViewed, { saleReceiptId: 1 }],
      [events.creditNote.onPdfViewed, { creditNoteId: 2 }],
      [events.saleEstimate.onPdfViewed, { saleEstimateId: 3 }],
      [events.saleEstimate.onViewed, { saleEstimateId: 3 }],
    ]);
  });

  /** Verify both display formats at the request boundary. */
  it('tracks cash flow only after the report succeeds', async () => {
    const app = {
      table: jest.fn().mockResolvedValue([]),
      sheet: jest.fn().mockResolvedValue({}),
    };
    const controller = new CashflowController(bus, app as any);
    await controller.getCashflow(
      {} as any,
      null,
      AcceptType.ApplicationJsonTable,
    );
    await controller.getCashflow({} as any, null, AcceptType.ApplicationJson);
    app.sheet.mockRejectedValueOnce(new Error('failed'));
    await expect(
      controller.getCashflow({} as any, null, AcceptType.ApplicationJson),
    ).rejects.toThrow('failed');
    expect(emit).toHaveBeenCalledTimes(2);
    expect(emit).toHaveBeenCalledWith(
      events.reports.onCashflowStatementViewed,
      {},
    );
  });
});
