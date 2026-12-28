import { ConfigService } from '@nestjs/config';
import * as nodemailer from 'nodemailer';
import { Mail } from '../Mail/Mail';
import { MailTransporter } from '../Mail/MailTransporter.service';
import { mergeAndValidateMailOptions } from '../MailNotification/utils';
import type { MailSendersService } from '../MailSenders/MailSenders.service';
import type { TenancyContext } from '../Tenancy/TenancyContext.service';
import { MailTenancy } from './MailTenancy.service';

const platform = {
  mail: 'no-reply@platform.com',
  label: 'Acme Inc.',
  primary: true,
};
const billing = {
  mail: 'billing@acme.com',
  label: 'Acme, Billing',
  primary: true,
};
const notification = {
  fromOptions: [billing],
  from: [billing.mail],
  toOptions: [],
  to: ['customer@example.com'],
  cc: ['cc@example.com'],
  bcc: ['bcc@example.com'],
  subject: 'Invoice',
  message: 'Please find the invoice attached.',
};

/**
 * Creates an isolated organization and captures both SMTP transports.
 */
function setup(
  from: string | { address?: string; name?: string } = platform.mail,
  resendApiKey = 'test-key',
) {
  const smtp = { sendMail: jest.fn() };
  const resend = { sendMail: jest.fn() };
  jest
    .spyOn(nodemailer, 'createTransport')
    .mockReturnValue(resend as unknown as nodemailer.Transporter);
  const context = {
    getTenantMetadata: jest.fn().mockResolvedValue({ name: platform.label }),
  };
  const senders = {
    getVerifiedSenders: jest.fn().mockResolvedValue([]),
    resolveSender: jest.fn().mockResolvedValue(null),
  };
  const service = new MailTenancy(
    context as unknown as TenancyContext,
    new ConfigService({ mail: { from, resendApiKey } }),
    senders as unknown as MailSendersService,
    new MailTransporter(smtp as unknown as nodemailer.Transporter),
  );
  return { service, senders, smtp, resend };
}

/** Verifies sender selection and delivery without contacting an SMTP server. */
describe('MailTenancy', () => {
  /** Restore the transport factory after each case. */
  afterEach(() => {
    jest.restoreAllMocks();
  });

  /** Keeps the platform address usable regardless of configuration format. */
  it.each([platform.mail, { name: 'Platform', address: platform.mail }])(
    'supports the platform sender %j without Resend',
    /**
     * Protects SMTP-only installs from custom sender queries.
     */
    async (from) => {
      const { service, senders, smtp } = setup(from, '');
      await expect(service.senders()).resolves.toEqual([platform]);
      await service.send(notification);
      expect(smtp.sendMail).toHaveBeenCalledTimes(1);
      expect(nodemailer.createTransport).not.toHaveBeenCalled();
      expect(senders.getVerifiedSenders).not.toHaveBeenCalled();
      expect(senders.resolveSender).not.toHaveBeenCalled();
    },
  );

  /** Avoids delivering with an invalid default From address. */
  it('omits an empty platform address and fails safely without a fallback', async () => {
    const { service, smtp, senders } = setup({ name: 'Platform' });
    await expect(service.senders()).resolves.toEqual([]);
    expect(senders.getVerifiedSenders).not.toHaveBeenCalled();
    await expect(service.send(notification)).rejects.toThrow(
      'No verified sender',
    );
    expect(smtp.sendMail).not.toHaveBeenCalled();
  });

  /** Exercises changes in verified status without restarting the service. */
  it('uses the platform as primary until a verified primary is available', async () => {
    const { service, senders } = setup();
    const secondary = { ...billing, primary: false };
    senders.getVerifiedSenders.mockResolvedValueOnce([secondary]);
    await expect(service.senders()).resolves.toEqual([secondary, platform]);
    senders.getVerifiedSenders.mockResolvedValueOnce([billing]);
    await expect(service.senders()).resolves.toEqual([
      billing,
      { ...platform, primary: false },
    ]);
  });

  /** Covers automatic delivery and guards against spoofed client labels. */
  it('sends through Resend using the current verified identity and preserves the message', async () => {
    const { service, senders, smtp, resend } = setup();
    const sender = { name: billing.label, address: billing.mail };
    senders.getVerifiedSenders.mockResolvedValue([billing]);
    senders.resolveSender.mockResolvedValue(sender);
    const options = mergeAndValidateMailOptions(
      { ...notification, fromOptions: await service.senders() },
      { fromOptions: [{ ...billing, label: 'Impostor' }] },
    );
    expect(options.fromOptions[0]).toEqual(billing);
    const attachments = [
      { filename: 'invoice.pdf', content: Buffer.from('pdf') },
    ];
    await service.send(options, attachments);
    expect(nodemailer.createTransport).toHaveBeenCalledWith({
      host: 'smtp.resend.com',
      port: 465,
      secure: true,
      auth: { user: 'resend', pass: 'test-key' },
    });
    expect(senders.resolveSender).toHaveBeenCalledWith(billing.mail);
    expect(resend.sendMail).toHaveBeenCalledWith({
      from: sender,
      to: options.to,
      cc: options.cc,
      bcc: options.bcc,
      subject: options.subject,
      html: options.message,
      attachments,
    });
    expect(smtp.sendMail).not.toHaveBeenCalled();
  });

  it.each([
    { from: [platform.mail] },
    { from: [billing.mail] },
    { from: ['untrusted@another-tenant.com'] },
    { from: [billing.mail, 'injected@example.org'] },
  ])(
    'uses only the platform relay when the selection $from cannot be verified',
    /**
     * Ensures queued and forged addresses never become SMTP headers directly.
     */
    async ({ from }) => {
      const { service, smtp, resend } = setup();
      await service.send({ ...notification, from });
      expect(smtp.sendMail).toHaveBeenCalledWith(
        expect.objectContaining({ from: new Mail().from }),
      );
      expect(resend.sendMail).not.toHaveBeenCalled();
    },
  );

  /** Prevents duplicate delivery if the provider already accepted the message. */
  it('does not retry a Resend SMTP failure through the platform relay', async () => {
    const { service, senders, resend, smtp } = setup();
    senders.resolveSender.mockResolvedValue({
      name: billing.label,
      address: billing.mail,
    });
    resend.sendMail.mockRejectedValue(new Error('SMTP timeout'));
    await expect(service.send(notification)).rejects.toThrow('SMTP timeout');
    expect(smtp.sendMail).not.toHaveBeenCalled();
  });
});
