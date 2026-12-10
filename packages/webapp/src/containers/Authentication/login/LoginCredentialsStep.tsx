import { browserSupportsWebAuthn } from '@simplewebauthn/browser';
import { Formik, type FormikHelpers } from 'formik';
import styled from 'styled-components';
import { AuthDivider } from '../_components';
import { useAuthMetaBoot } from '../AuthMetaBoot';
import { GoogleAuthButton } from '../GoogleAuthButton';
import { LoginForm } from '../LoginForm';
import { PasskeySigninButton } from '../PasskeySigninButton';
import { LoginSchema, type LoginValues } from '../utils';
import type { AuthSigninResponse } from '@bigcapital/sdk-ts';
import { FormattedMessage as T } from '@/components';

const initialValues: LoginValues = {
  crediential: '',
  password: '',
  keepLoggedIn: false,
};

interface LoginCredentialsStepProps {
  onSubmit: (values: LoginValues, helpers: FormikHelpers<LoginValues>) => void;
  onPasskeySuccess: (auth: AuthSigninResponse) => void;
}

export function LoginCredentialsStep({
  onSubmit,
  onPasskeySuccess,
}: LoginCredentialsStepProps) {
  const { googleEnabled } = useAuthMetaBoot();
  const passkeySupported = browserSupportsWebAuthn();

  return (
    <>
      <Formik
        initialValues={initialValues}
        validationSchema={LoginSchema}
        onSubmit={onSubmit}
        component={LoginForm}
      />
      {(googleEnabled || passkeySupported) && (
        <AlternativeSignin>
          <AuthDivider>
            <T id={'or_continue_with'} />
          </AuthDivider>
          {googleEnabled && <GoogleAuthButton />}
          {passkeySupported && (
            <PasskeySigninButton onSuccess={onPasskeySuccess} />
          )}
        </AlternativeSignin>
      )}
    </>
  );
}

const AlternativeSignin = styled.div`
  display: flex;
  flex-direction: column;
  gap: 12px;
  margin-top: 20px;
`;
