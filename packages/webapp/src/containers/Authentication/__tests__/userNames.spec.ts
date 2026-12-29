import { UserFormSchema } from '../../Dialogs/UserFormDialog/UserForm.schema';
import { InviteAcceptSchema, RegisterSchema } from '../utils';

jest.mock('react-intl-universal');

const user = {
  firstName: 'Mary Jane',
  lastName: 'de la Cruz',
  email: 'mary@example.com',
  password: 'ExamplePassword1!',
  roleId: '1',
};

describe.each([
  { form: 'registration', schema: RegisterSchema },
  { form: 'invite acceptance', schema: InviteAcceptSchema },
  { form: 'user editing', schema: UserFormSchema },
])(
  '$form',
  /**
   * Checks the required name fields on each form.
   */
  ({ schema }) => {
    it.each(['firstName', 'lastName'])(
      'treats whitespace-only %s as missing',
      /**
       * Verifies that whitespace triggers the existing required error.
       */
      async (field) => {
        await expect(
          schema.validate({ ...user, [field]: ' \t\u00a0' }),
        ).rejects.toMatchObject({ path: field, type: 'required' });
      },
    );

    /** Verifies that names with multiple words remain valid. */
    it('preserves spaces within names', async () => {
      await expect(schema.validate(user)).resolves.toMatchObject({
        firstName: user.firstName,
        lastName: user.lastName,
      });
    });
  },
);
