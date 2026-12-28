import { Button, Classes, Intent } from '@blueprintjs/core';
import { KeyIcon } from '@blueprintjs/icons/next';
import {
  browserSupportsWebAuthn,
  startAuthentication,
} from '@simplewebauthn/browser';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import intl from 'react-intl-universal';
import { AuthSubmitButton } from '../../_components';
import { MfaStepLinks, MfaStepText, MfaStepTitle } from '../MfaStepLayout';
import { useHandleMfaError } from '../useHandleMfaError';
import { useMfaPrepare, useMfaVerify } from '../useMfa';
import type { MfaVerifyStepProps } from '../types';
import type { AuthSigninResponse } from '@bigcapital/sdk-ts';
import { AppToaster as Toaster } from '@/components';

/**
 * Security key / passkey second-factor verification step during sign-in.
 */
export function WebAuthnVerifyStep({
  challenge,
  onVerified,
  onRestart,
  onUseAnotherMethod,
  onUseRecoveryCode,
}: MfaVerifyStepProps) {
  const { prepare } = useMfaPrepare();
  const { verify } = useMfaVerify();
  const handleError = useHandleMfaError(onRestart);
  const [busy, setBusy] = useState(false);
  const autoTriggered = useRef(false);

  const runVerification = useCallback(async () => {
    if (!browserSupportsWebAuthn()) {
      Toaster.show({
        message: intl.get('webauthn.unsupported_browser'),
        intent: Intent.DANGER,
      });
      return;
    }
    setBusy(true);
    try {
      const prepared = (await prepare(challenge.token, 'webauthn')) as {
        optionsJson?: string;
        options_json?: string;
      };
      const optionsJson = prepared.optionsJson ?? prepared.options_json ?? '';
      const assertion = await startAuthentication({
        optionsJSON: JSON.parse(optionsJson),
      });
      const auth = await verify({
        challengeToken: challenge.token,
        method: 'webauthn',
        credentialJson: JSON.stringify(assertion),
      });
      onVerified(auth as AuthSigninResponse);
    } catch (error: unknown) {
      const name = (error as { name?: string })?.name;
      if (name === 'NotAllowedError' || name === 'AbortError') {
        Toaster.show({
          message: intl.get('webauthn.prompt_cancelled'),
          intent: Intent.WARNING,
        });
      } else {
        handleError(error);
      }
    } finally {
      setBusy(false);
    }
  }, [challenge.token, prepare, verify, onVerified, handleError]);

  useEffect(() => {
    if (autoTriggered.current) return;
    autoTriggered.current = true;
    runVerification();
  }, [runVerification]);

  return (
    <div>
      <MfaStepTitle>{intl.get('mfa.method_webauthn')}</MfaStepTitle>
      <MfaStepText className={Classes.TEXT_MUTED}>
        {intl.get('webauthn.signin_hint')}
      </MfaStepText>

      <AuthSubmitButton
        type="button"
        icon={<KeyIcon />}
        intent={Intent.PRIMARY}
        fill={true}
        large={true}
        loading={busy}
        onClick={runVerification}
        data-testId="webauthn-verify-submit"
      >
        {intl.get('webauthn.verify_button')}
      </AuthSubmitButton>

      <MfaStepLinks>
        <span>
          {onUseRecoveryCode && (
            <Button minimal small onClick={onUseRecoveryCode}>
              {intl.get('two_factor.use_recovery_code')}
            </Button>
          )}
          {onUseAnotherMethod && (
            <Button minimal small onClick={onUseAnotherMethod}>
              {intl.get('mfa.use_another_method')}
            </Button>
          )}
        </span>
        <Button minimal small onClick={onRestart}>
          {intl.get('two_factor.back_to_signin')}
        </Button>
      </MfaStepLinks>
    </div>
  );
}
