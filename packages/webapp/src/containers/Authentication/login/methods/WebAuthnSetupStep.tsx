import {
  Button,
  Classes,
  FormGroup,
  InputGroup,
  Intent,
} from '@blueprintjs/core';
import { KeyIcon } from '@blueprintjs/icons/next';
import {
  browserSupportsWebAuthn,
  startRegistration,
} from '@simplewebauthn/browser';
import React, { useState } from 'react';
import intl from 'react-intl-universal';
import { AuthSubmitButton } from '../../_components';
import { MfaStepLinks, MfaStepText, MfaStepTitle } from '../MfaStepLayout';
import { useHandleMfaError } from '../useHandleMfaError';
import { useMfaSetupConfirm, useMfaSetupStart } from '../useMfa';
import type { MfaSetupStepProps } from '../types';
import { AppToaster as Toaster } from '@/components';

/**
 * Required WebAuthn setup during sign-in (when an organization enforces MFA
 * and the user picks security key / passkey).
 */
export function WebAuthnSetupStep({
  challenge,
  onSetupConfirmed,
  onRestart,
}: MfaSetupStepProps) {
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const { start } = useMfaSetupStart();
  const { confirm } = useMfaSetupConfirm();
  const handleError = useHandleMfaError(onRestart);

  const handleRegister = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!browserSupportsWebAuthn()) {
      Toaster.show({
        message: intl.get('webauthn.unsupported_browser'),
        intent: Intent.DANGER,
      });
      return;
    }

    setBusy(true);
    try {
      const started = (await start(challenge.token, 'webauthn')) as {
        optionsJson?: string;
        options_json?: string;
      };
      const optionsJson = started.optionsJson ?? started.options_json ?? '';
      const attestation = await startRegistration({
        optionsJSON: JSON.parse(optionsJson),
      });
      const result = await confirm(challenge.token, '', 'webauthn', {
        credentialJson: JSON.stringify(attestation),
        name: name.trim() || intl.get('webauthn.default_key_name'),
      });
      onSetupConfirmed(result);
    } catch (error: unknown) {
      const errName = (error as { name?: string })?.name;
      if (errName === 'NotAllowedError' || errName === 'AbortError') {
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
  };

  return (
    <form onSubmit={handleRegister}>
      <MfaStepTitle>{intl.get('two_factor.setup_required_title')}</MfaStepTitle>
      <MfaStepText className={Classes.TEXT_MUTED}>
        {intl.get('webauthn.setup_required_hint')}
      </MfaStepText>

      <FormGroup label={intl.get('webauthn.key_name_label')}>
        <InputGroup
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder={intl.get('webauthn.key_name_placeholder')}
          maxLength={100}
          large={true}
          data-testId="webauthn-setup-name"
        />
      </FormGroup>

      <AuthSubmitButton
        type="submit"
        icon={<KeyIcon />}
        intent={Intent.PRIMARY}
        fill={true}
        large={true}
        loading={busy}
        data-testId="webauthn-setup-submit"
      >
        {intl.get('webauthn.register_and_signin')}
      </AuthSubmitButton>

      <MfaStepLinks>
        <Button minimal small onClick={onRestart}>
          {intl.get('two_factor.back_to_signin')}
        </Button>
      </MfaStepLinks>
    </form>
  );
}
