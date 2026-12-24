import { lazy } from 'react';
import { EnsureAuthenticated } from '@/components/Guards/EnsureAuthenticated';
import { EnsureUserEmailNotVerified } from '@/components/Guards/EnsureUserEmailNotVerified';

const RegisterVerify = lazy(() =>
  import('./RegisterVerify').then((module) => ({
    default: module.RegisterVerify,
  })),
);

export function RegisterVerifyPage() {
  return (
    <EnsureAuthenticated>
      <EnsureUserEmailNotVerified>
        <RegisterVerify />
      </EnsureUserEmailNotVerified>
    </EnsureAuthenticated>
  );
}
