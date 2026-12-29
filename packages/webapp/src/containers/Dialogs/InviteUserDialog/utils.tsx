import intl from 'react-intl-universal';
import { getDisposableEmailError } from '@/utils/account-email-errors';

interface ResponseError {
  type: string;
}

/**
 * Maps rejected invitations to inline field errors.
 */
export const transformApiErrors = (errors: ResponseError[]) => {
  const emailError = getDisposableEmailError(errors);
  if (emailError) {
    return { email: emailError };
  }

  const fields: Record<string, string> = {};
  if (errors.find((error) => error.type === 'EMAIL.ALREADY.INVITED')) {
    fields.email = intl.get('email_is_already_used');
  }
  if (errors.find((error) => error.type === 'EMAIL.ALREADY.EXISTS')) {
    fields.email = intl.get('email_is_already_used');
  }
  return fields;
};
