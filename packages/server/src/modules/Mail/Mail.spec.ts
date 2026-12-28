import { createTransport } from 'nodemailer';
import { Mail } from './Mail';

/** Check the serialized SMTP headers locally without delivering any messages. */
describe('Mail platform sender', () => {
  const originalEnv = process.env;
  const transport = createTransport({ streamTransport: true, buffer: true });

  /** Isolate each platform configuration from the test runner's environment. */
  beforeEach(() => {
    process.env = { ...originalEnv, MAIL_FROM_ADDRESS: 'mail@platform.com' };
    delete process.env.MAIL_FROM_NAME;
  });

  /** Restore the caller's environment even after a failed assertion. */
  afterEach(() => {
    process.env = originalEnv;
  });

  /** Preserve the mailbox with no display name or explicit override. */
  it('uses the bare address when MAIL_FROM_NAME is unset', () => {
    expect(new Mail().from).toBe('mail@platform.com');
  });

  it.each(['mail@platform.com', '<mail@platform.com>'])(
    'emits a single named From mailbox for %s',
    /**
     * Ensure commas and quotes in a display name survive MIME generation.
     */
    async (address) => {
      process.env.MAIL_FROM_ADDRESS = address;
      process.env.MAIL_FROM_NAME = 'Acme, "Billing"';
      const mail = new Mail().setTo('customer@example.org');
      const { message } = await transport.sendMail(mail.mailOptions);
      expect(message.toString()).toContain(
        'From: "Acme, \\"Billing\\"" <mail@platform.com>',
      );
    },
  );

  /** Keep Mail.setFrom available to existing callers. */
  it('preserves an explicit sender', () => {
    const mail = new Mail().setFrom('support@platform.com');
    expect(mail.mailOptions.from).toBe('support@platform.com');
  });
});
