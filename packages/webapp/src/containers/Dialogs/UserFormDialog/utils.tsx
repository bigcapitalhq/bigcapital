import intl from 'react-intl-universal';
import { getDisposableEmailError } from '@/utils/account-email-errors';

interface ResponseError {
  type: string;
}

interface TransformErrorsArgs {
  setErrors: (errors: Partial<Record<string, string>>) => void;
  setCalloutCode: (codes: number[]) => void;
}

/**
 * Shows errors for rejected changes to the user's email or role.
 */
export const transformErrors = (
  errors: ResponseError[],
  { setErrors, setCalloutCode }: TransformErrorsArgs,
) => {
  const emailError = getDisposableEmailError(errors);
  if (emailError) {
    setErrors({ email: emailError });
    return;
  }
  if (
    errors.find((error) => error.type === 'CANNOT_AUTHORIZED_USER_MUTATE_ROLE')
  ) {
    setCalloutCode([200]);
    setErrors({
      roleId: intl.get('roles.error.you_cannot_change_your_own_role'),
    });
  }
};
