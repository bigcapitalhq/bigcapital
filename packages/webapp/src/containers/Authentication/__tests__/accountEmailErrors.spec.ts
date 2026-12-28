import intl from 'react-intl-universal';
import { transformApiErrors } from '../../Dialogs/InviteUserDialog/utils';
import { transformErrors } from '../../Dialogs/UserFormDialog/utils';
import { transformRegisterErrorsToForm } from '../utils';
import { getDisposableEmailError } from '@/utils/account-email-errors';

jest.mock('react-intl-universal');
jest.mocked(intl.get).mockImplementation(
  /**
   * Returns translation keys so the checks are independent of the active locale.
   */
  (key) => key,
);

const code = 'DISPOSABLE_EMAIL_NOT_ALLOWED';
const errors = [{ type: code }];
const message = 'disposable_email_not_allowed';

/** Checks the field error shown by each form that can create or change a pending user. */
it('shows the disposable inbox error on the email field', () => {
  expect(transformRegisterErrorsToForm(errors)).toEqual({ email: message });
  expect(transformApiErrors(errors)).toEqual({ email: message });

  const setErrors = jest.fn();
  transformErrors(errors, { setErrors, setCalloutCode: jest.fn() });
  expect(setErrors).toHaveBeenCalledWith({ email: message });
});

/** Checks that other failures still use the generic bulk invitation message. */
it('recognizes only the disposable inbox code in bulk invitation failures', () => {
  expect(getDisposableEmailError(code)).toBe(message);
  expect(getDisposableEmailError('Failed to send invitation')).toBeUndefined();
});
