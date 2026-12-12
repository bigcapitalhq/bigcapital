import { Test, TestingModule } from '@nestjs/testing';
import { EventEmitter2, EventEmitterModule } from '@nestjs/event-emitter';
import { events } from '@/common/events/events';
import { ServiceError } from '@/modules/Items/ServiceError';
import { ValidateAttachments } from '../ValidateAttachments';
import { LinkAttachment } from '../LinkAttachment';
import { UnlinkAttachment } from '../UnlinkAttachment';
import { AttachmentsOnBills } from './AttachmentsOnBills';
import { AttachmentsOnCreditNote } from './AttachmentsOnCreditNote';
import { AttachmentsOnExpenses } from './AttachmentsOnExpenses';
import { AttachmentsOnManualJournals } from './AttachmentsOnManualJournals';
import { AttachmentsOnBillPayments } from './AttachmentsOnPaymentsMade';
import { AttachmentsOnPaymentsReceived } from './AttachmentsOnPaymentsReceived';
import { AttachmentsOnSaleEstimates } from './AttachmentsOnSaleEstimates';
import { AttachmentsOnSaleInvoiceCreated } from './AttachmentsOnSaleInvoice';
import { AttachmentsOnSaleReceipt } from './AttachmentsOnSaleReceipts';
import { AttachmentsOnVendorCredits } from './AttachmentsOnVendorCredits';

/**
 * Each event that validates attachment keys before a transaction is saved,
 * and the payload key that carries the DTO.
 */
const cases = [
  { event: events.bill.onCreating, dtoKey: 'billDTO' },
  { event: events.bill.onEditing, dtoKey: 'billDTO' },
  { event: events.creditNote.onCreating, dtoKey: 'creditNoteDTO' },
  { event: events.expenses.onCreating, dtoKey: 'expenseDTO' },
  { event: events.expenses.onEditing, dtoKey: 'expenseDTO' },
  { event: events.manualJournals.onCreating, dtoKey: 'manualJournalDTO' },
  { event: events.manualJournals.onEditing, dtoKey: 'manualJournalDTO' },
  { event: events.billPayment.onCreating, dtoKey: 'billPaymentDTO' },
  { event: events.paymentReceive.onCreating, dtoKey: 'paymentReceiveDTO' },
  { event: events.saleEstimate.onCreating, dtoKey: 'estimateDTO' },
  { event: events.saleInvoice.onCreating, dtoKey: 'saleInvoiceDTO' },
  { event: events.saleReceipt.onCreating, dtoKey: 'saleReceiptDTO' },
  { event: events.vendorCredit.onCreating, dtoKey: 'vendorCreditCreateDTO' },
];

describe('Attachments validation subscribers', () => {
  let moduleRef: TestingModule;
  let eventEmitter: EventEmitter2;
  let validate: jest.Mock;

  beforeEach(async () => {
    validate = jest.fn(async (keys: string[]) => {
      if (keys.includes('missing-key')) {
        throw new ServiceError('DOCUMENT_KEYS_INVALID');
      }
    });
    moduleRef = await Test.createTestingModule({
      imports: [EventEmitterModule.forRoot()],
      providers: [
        { provide: ValidateAttachments, useValue: { validate } },
        { provide: LinkAttachment, useValue: {} },
        { provide: UnlinkAttachment, useValue: {} },
        AttachmentsOnBills,
        AttachmentsOnCreditNote,
        AttachmentsOnExpenses,
        AttachmentsOnManualJournals,
        AttachmentsOnBillPayments,
        AttachmentsOnPaymentsReceived,
        AttachmentsOnSaleEstimates,
        AttachmentsOnSaleInvoiceCreated,
        AttachmentsOnSaleReceipt,
        AttachmentsOnVendorCredits,
      ],
    }).compile();
    await moduleRef.init();
    eventEmitter = moduleRef.get(EventEmitter2);
  });

  afterEach(async () => {
    await moduleRef.close();
  });

  it.each(cases)(
    'refuses the save on $event when an attachment key is unknown',
    async ({ event, dtoKey }) => {
      await expect(
        eventEmitter.emitAsync(event, {
          [dtoKey]: { attachments: [{ key: 'missing-key' }] },
        }),
      ).rejects.toBeInstanceOf(ServiceError);
      expect(validate).toHaveBeenCalledWith(['missing-key']);
    },
  );

  it.each(cases)(
    'lets the save go on $event when the attachment keys exist',
    async ({ event, dtoKey }) => {
      await expect(
        eventEmitter.emitAsync(event, {
          [dtoKey]: { attachments: [{ key: 'uploaded-key' }] },
        }),
      ).resolves.toBeDefined();
      expect(validate).toHaveBeenCalledWith(['uploaded-key']);
    },
  );

  it.each(cases)(
    'skips validation on $event when there are no attachments',
    async ({ event, dtoKey }) => {
      await eventEmitter.emitAsync(event, { [dtoKey]: { attachments: [] } });
      expect(validate).not.toHaveBeenCalled();
    },
  );
});
