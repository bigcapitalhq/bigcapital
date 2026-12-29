import { BadRequestException } from '@nestjs/common';
import { ValidationPipe } from '@/common/pipes/ClassValidation.pipe';
import { ValidateEnterpriseLicenseDto } from './EnterpriseLicense.controller';

const pipe = new ValidationPipe();
const metadata = {
  type: 'body',
  metatype: ValidateEnterpriseLicenseDto,
} as const;

it.each(['a', 'A'.repeat(256)])(
  'accepts a key at the length boundary after trimming (case %#)',
  /**
   * Preserve the key's case and trim only the surrounding whitespace.
   */
  async (licenseKey) => {
    await expect(
      pipe.transform({ licenseKey: `  ${licenseKey}\n` }, metadata),
    ).resolves.toEqual({ licenseKey });
  },
);

it.each([undefined, null, 123, '', '  \t', 'A'.repeat(257)])(
  'rejects invalid keys before contacting Bigcapital Licensing (case %#)',
  /**
   * Apply the same trimmed 1–256 character limit as the licensing server.
   */
  async (licenseKey) => {
    await expect(pipe.transform({ licenseKey }, metadata)).rejects.toThrow(
      BadRequestException,
    );
  },
);
