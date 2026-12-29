import { BadRequestException } from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { ValidationPipe } from '@/common/pipes/ClassValidation.pipe';
import { AuthSignupDto } from '@/modules/Auth/dtos/AuthSignup.dto';
import { EditUserDto } from './EditUser.dto';
import { InviteUserDto, SendInviteUserDto } from './InviteUser.dto';

const pipe = new ValidationPipe();
const email = 'user@example.com';
const password = 'StrongPassword123!';

/** Check that transformation trims only strings before validation. */
it('trims a name without coercing non-string input', () => {
  const dto = plainToInstance(AuthSignupDto, {
    firstName: ' Ana ',
    lastName: 42,
  });
  expect(dto).toMatchObject({ firstName: 'Ana', lastName: 42 });
});

for (const { metatype, fields } of [
  { metatype: AuthSignupDto, fields: { email, password } },
  { metatype: InviteUserDto, fields: { password } },
  { metatype: EditUserDto, fields: { email, roleId: 1 } },
]) {
  const metadata = { type: 'body', metatype } as const;
  const input = {
    ...fields,
    firstName: '  Ana María ',
    lastName: ' de León  ',
  };

  it.each(['firstName', 'lastName'])(
    `${metatype.name} rejects a whitespace-only %s`,
    /**
     * Check each name independently with the other fields valid.
     */
    async (field) => {
      await expect(
        pipe.transform({ ...input, [field]: ' \t\n\u00a0' }, metadata),
      ).rejects.toBeInstanceOf(BadRequestException);
    },
  );

  /** Check the names passed from the validation pipe to the controller. */
  it(`${metatype.name} trims only the edges of names`, async () => {
    await expect(pipe.transform(input, metadata)).resolves.toMatchObject({
      ...fields,
      firstName: 'Ana María',
      lastName: 'de León',
    });
  });
}

/** Verify the initial invitation only needs an email and role. */
it('allows sending an invitation without names', async () => {
  const input = { email, roleId: 1 };
  await expect(
    pipe.transform(input, { type: 'body', metatype: SendInviteUserDto }),
  ).resolves.toMatchObject(input);
});
