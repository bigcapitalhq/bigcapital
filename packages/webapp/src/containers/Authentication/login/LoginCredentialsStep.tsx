import { Formik, FormikHelpers } from 'formik';
import { useAuthMetaBoot } from '../AuthMetaBoot';
import { GoogleAuthSection } from '../GoogleAuthButton';
import { LoginForm } from '../LoginForm';
import { PasskeySigninSection } from '../PasskeySigninButton';
import { LoginSchema, LoginValues } from '../utils';
import type { AuthSigninResponse } from '@bigcapital/sdk-ts';

const initialValues: LoginValues = {
  crediential: '',
  password: '',
  keepLoggedIn: false,
};

interface LoginCredentialsStepProps {
  onSubmit: (values: LoginValues, helpers: FormikHelpers<LoginValues>) => void;
  onPasskeySuccess: (auth: AuthSigninResponse) => void;
}

/**
 * The first step: Google, passkey, email and password.
 */
export function LoginCredentialsStep({
  onSubmit,
  onPasskeySuccess,
}: LoginCredentialsStepProps) {
  const { googleEnabled } = useAuthMetaBoot();

  return (
    <>
      {googleEnabled && <GoogleAuthSection />}
      <PasskeySigninSection onSuccess={onPasskeySuccess} />
      <Formik
        initialValues={initialValues}
        validationSchema={LoginSchema}
        onSubmit={onSubmit}
        component={LoginForm}
      />
    </>
  );
}
