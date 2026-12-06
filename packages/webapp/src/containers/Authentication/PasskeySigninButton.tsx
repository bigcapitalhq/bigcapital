import { Button, Intent } from '@blueprintjs/core';
import {
  browserSupportsWebAuthn,
  startAuthentication,
} from '@simplewebauthn/browser';
import React, { useState } from 'react';
import intl from 'react-intl-universal';
import styled from 'styled-components';
import type { AuthSigninResponse } from '@bigcapital/sdk-ts';
import { AppToaster as Toaster, FormattedMessage as T } from '@/components';
import { getTwoFactorErrorMessage } from '@/containers/TwoFactor/utils';
import {
  useAuthPasskeySigninOptions,
  useAuthPasskeySigninVerify,
} from '@/hooks/query';

interface PasskeySigninSectionProps {
  onSuccess: (auth: AuthSigninResponse) => void;
  showDivider?: boolean;
}

/**
 * Passwordless "Sign in with a passkey" button using discoverable WebAuthn
 * credentials. Hidden automatically in browsers that do not support WebAuthn.
 */
export function PasskeySigninSection({
  onSuccess,
  showDivider = true,
}: PasskeySigninSectionProps) {
  const [loading, setLoading] = useState(false);
  const { mutateAsync: fetchOptions } = useAuthPasskeySigninOptions();
  const { mutateAsync: verifyPasskey } = useAuthPasskeySigninVerify();

  if (!browserSupportsWebAuthn()) {
    return null;
  }

  const handleClick = async () => {
    setLoading(true);
    try {
      const raw = (await fetchOptions({})) as {
        challengeToken?: string;
        challenge_token?: string;
        optionsJson?: string;
        options_json?: string;
      };
      const challengeToken = raw.challengeToken ?? raw.challenge_token ?? '';
      const optionsJson = raw.optionsJson ?? raw.options_json ?? '';

      const assertion = await startAuthentication({
        optionsJSON: JSON.parse(optionsJson),
      });

      const auth = await verifyPasskey({
        challengeToken,
        credentialJson: JSON.stringify(assertion),
      });
      onSuccess(auth as AuthSigninResponse);
    } catch (error: unknown) {
      const name = (error as { name?: string })?.name;
      if (name === 'NotAllowedError' || name === 'AbortError') {
        Toaster.show({
          message: intl.get('webauthn.prompt_cancelled'),
          intent: Intent.WARNING,
        });
      } else {
        Toaster.show({
          message: getTwoFactorErrorMessage(error),
          intent: Intent.DANGER,
        });
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <SectionRoot>
      <PasskeyButton
        type="button"
        icon="key"
        large={true}
        fill={true}
        intent={Intent.NONE}
        loading={loading}
        onClick={handleClick}
        data-testId="passkey-signin-button"
      >
        <T id={'passkey.signin_button'} />
      </PasskeyButton>
      {showDivider && (
        <Divider>
          <span>
            <T id={'or'} />
          </span>
        </Divider>
      )}
    </SectionRoot>
  );
}

const SectionRoot = styled.div`
  margin-bottom: 14px;
`;

const PasskeyButton = styled(Button)`
  font-weight: 500;
`;

const Divider = styled.div`
  display: flex;
  align-items: center;
  margin-top: 16px;
  color: #8f99a8;
  font-size: 12px;
  text-transform: uppercase;

  &::before,
  &::after {
    content: '';
    flex: 1;
    border-bottom: 1px solid var(--x-color-border, #e5e8eb);
  }

  span {
    padding: 0 10px;
  }
`;
