import { getQueueToken } from '@nestjs/bullmq';
import { EventEmitterModule } from '@nestjs/event-emitter';
import { Test, TestingModule } from '@nestjs/testing';
import { ServiceError } from '@/modules/Items/ServiceError';
import { MailTenancy } from '@/modules/MailTenancy/MailTenancy.service';
import { TenancyContext } from '@/modules/Tenancy/TenancyContext.service';
import { DeliverSaleEstimateService } from '../commands/DeliverSaleEstimate.service';
import { SendSaleEstimateMail } from '../commands/SendSaleEstimateMail';
import { ERRORS } from '../constants';
import { GetSaleEstimatePdf } from '../queries/GetSaleEstimatePdf';
import { SendSaleEstimateMailQueue } from '../types/SaleEstimates.types';
import { SaleEstimateMarkDeliveredOnMailSentSubscriber } from './SaleEstimateMarkDeliveredOnMailSent';

/** The test provides the message and PDF without rendering templates. */
jest.mock('@bigcapital/email-components', () => ({}));
/** Keep the PDF renderer out of the mail lifecycle test. */
jest.mock('@bigcapital/pdf-templates', () => ({}));

/** Exercises the worker's mail events with a local transport and queue. */
describe('Estimate email delivery', () => {
  let moduleRef: TestingModule;
  let mail: SendSaleEstimateMail;
  const add = jest.fn();
  const send = jest.fn();
  const deliverSaleEstimate = jest.fn();
  const pdf = Buffer.from('estimate');
  const getSaleEstimatePdf = jest.fn().mockResolvedValue([pdf, 'Estimate-7']);

  /** Connect the real worker command to its delivery subscriber. */
  beforeAll(async () => {
    moduleRef = await Test.createTestingModule({
      imports: [EventEmitterModule.forRoot()],
      providers: [
        SendSaleEstimateMail,
        SaleEstimateMarkDeliveredOnMailSentSubscriber,
        {
          provide: DeliverSaleEstimateService,
          useValue: { deliverSaleEstimate },
        },
        { provide: MailTenancy, useValue: { send } },
        { provide: GetSaleEstimatePdf, useValue: { getSaleEstimatePdf } },
        {
          provide: getQueueToken(SendSaleEstimateMailQueue),
          useValue: { add },
        },
        {
          provide: TenancyContext,
          useValue: {
            getTenant: jest.fn().mockResolvedValue({ organizationId: 'org' }),
            getSystemUser: jest.fn().mockResolvedValue({ id: 1 }),
          },
        },
      ],
    })
      .useMocker(
        /** Skip lookups performed by the stubbed template methods. */
        () => ({}),
      )
      .compile();
    await moduleRef.init();
    mail = moduleRef.get(SendSaleEstimateMail);
    jest.spyOn(mail, 'getMailOptions').mockResolvedValue({
      from: ['office@example.test'],
      to: ['customer@example.test'],
      fromOptions: [],
      toOptions: [],
      subject: 'Estimate',
      message: 'Your estimate',
      attachEstimate: true,
    });
    jest.spyOn(mail, 'formatMailOptions').mockImplementation(
      /** Preserve the merged message options, including attachment overrides. */
      async (_id, options) => options,
    );
  });

  /** Isolate worker attempts without changing the default mail options. */
  afterEach(() => {
    jest.clearAllMocks();
  });

  /** Release the event listeners after the suite. */
  afterAll(async () => {
    await moduleRef.close();
  });

  /** Queue acceptance and failed transport both leave the estimate in draft. */
  it('keeps a queued estimate as a draft if sending fails', async () => {
    await mail.triggerMail(7, {});
    expect(add).toHaveBeenCalledTimes(1);
    expect(deliverSaleEstimate).not.toHaveBeenCalled();
    send.mockRejectedValueOnce(new Error('Mail rejected'));
    await expect(mail.sendMail(7, {})).rejects.toThrow('Mail rejected');
    expect(deliverSaleEstimate).not.toHaveBeenCalled();
  });

  /** Attach the estimate PDF by default and deliver only after sending. */
  it('delivers the emailed estimate with the requested attachment', async () => {
    await mail.sendMail(7, {});
    expect(getSaleEstimatePdf).toHaveBeenCalledWith(7);
    expect(send).toHaveBeenCalledWith(expect.anything(), [
      { filename: 'Estimate-7.pdf', content: pdf },
    ]);
    expect(deliverSaleEstimate.mock.calls).toEqual([[7]]);
  });

  /** An already delivered estimate can be resent without changing its date. */
  it('accepts a resend with the PDF option turned off', async () => {
    deliverSaleEstimate.mockRejectedValueOnce(
      new ServiceError(ERRORS.SALE_ESTIMATE_ALREADY_DELIVERED),
    );
    await mail.sendMail(7, { attachEstimate: false });
    expect(getSaleEstimatePdf).not.toHaveBeenCalled();
    expect(send).toHaveBeenCalledWith(expect.anything(), []);
    expect(deliverSaleEstimate).toHaveBeenCalledWith(7);
  });

  /** Unexpected delivery failures must reach the worker. */
  it('propagates other delivery errors', async () => {
    const failure = new Error('Delivery rolled back');
    deliverSaleEstimate.mockRejectedValueOnce(failure);
    await expect(mail.sendMail(7, {})).rejects.toBe(failure);
  });
});
