import {
  Button,
  Classes,
  FormGroup,
  InputGroup,
  Intent,
  Spinner,
  Tag,
} from '@blueprintjs/core';
import { KeyIcon } from '@blueprintjs/icons/next';
import {
  browserSupportsWebAuthn,
  startAuthentication,
  startRegistration,
} from '@simplewebauthn/browser';
import moment from 'moment';
import React, { useEffect, useState } from 'react';
import intl from 'react-intl-universal';
import styled from 'styled-components';
import type { WebAuthnCredential } from '@bigcapital/sdk-ts';
import { AppToaster } from '@/components';
import { TwoFactorRecoveryCodes } from '@/containers/TwoFactor/TwoFactorRecoveryCodes';
import {
  getTwoFactorErrorMessage,
  getTwoFactorErrorType,
  TWO_FACTOR_ERROR_TYPES,
} from '@/containers/TwoFactor/utils';
import {
  useConfirmWebAuthnRecoveryCodes,
  useConfirmWebAuthnRegistration,
  useDeleteWebAuthnCredential,
  useRenameWebAuthnCredential,
  useStartWebAuthnDelete,
  useStartWebAuthnGoogleReauth,
  useStartWebAuthnRecoveryCodes,
  useStartWebAuthnRegisterReauth,
  useStartWebAuthnRegistration,
  useWebAuthnCredentials,
} from '@/hooks/query';

type Mode =
  | { kind: 'idle' }
  | { kind: 'add' }
  | { kind: 'codes'; codes: string[] }
  | { kind: 'regenerate' }
  | { kind: 'rename'; credential: WebAuthnCredential }
  | { kind: 'delete'; credential: WebAuthnCredential };

const showError = (error: unknown) =>
  AppToaster.show({
    message: getTwoFactorErrorMessage(error),
    intent: Intent.DANGER,
  });

/**
 * Security keys & passkeys (WebAuthn) management under Preferences -> Security.
 */
export function WebAuthnSettings() {
  const { data, isLoading } = useWebAuthnCredentials();
  const [mode, setMode] = useState<Mode>({ kind: 'idle' });
  const [keyName, setKeyName] = useState('');
  const [password, setPassword] = useState('');
  const [totpCode, setTotpCode] = useState('');
  const [recoveryCode, setRecoveryCode] = useState('');
  const [addReauthMethod, setAddReauthMethod] = useState<
    'key' | 'totp' | 'recovery' | null
  >(null);
  const [deleteReauthMethod, setDeleteReauthMethod] = useState<
    'key' | 'totp' | 'recovery'
  >('key');
  const [googleReauthToken, setGoogleReauthToken] = useState<string | null>(
    null,
  );
  const [registering, setRegistering] = useState(false);
  const [regenerating, setRegenerating] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const { mutateAsync: startGoogleReauth, isPending: isStartingGoogleReauth } =
    useStartWebAuthnGoogleReauth();
  const { mutateAsync: startRegReauth } = useStartWebAuthnRegisterReauth();
  const { mutateAsync: startReg } = useStartWebAuthnRegistration();
  const { mutateAsync: confirmReg } = useConfirmWebAuthnRegistration();
  const { mutateAsync: startRecovery } = useStartWebAuthnRecoveryCodes();
  const { mutateAsync: confirmRecovery } = useConfirmWebAuthnRecoveryCodes();
  const { mutateAsync: startDelete } = useStartWebAuthnDelete();
  const { mutateAsync: renameCred, isPending: isRenaming } =
    useRenameWebAuthnCredential();
  const { mutateAsync: deleteCred } = useDeleteWebAuthnCredential();

  const supported = browserSupportsWebAuthn();
  const credentials = data?.credentials ?? [];
  const recoveryCodesRemaining = data?.recoveryCodesRemaining ?? 0;
  const hasPassword = data?.hasPassword ?? true;
  const totpEnabled = data?.totpEnabled ?? false;
  const googleReauthAvailable = data?.googleReauthAvailable ?? false;
  const hasExistingMfa = credentials.length > 0 || totpEnabled;
  const defaultAddReauthMethod: 'key' | 'totp' | 'recovery' =
    credentials.length > 0 ? 'key' : totpEnabled ? 'totp' : 'recovery';
  const activeAddReauthMethod = addReauthMethod ?? defaultAddReauthMethod;
  const needsGoogleReauth =
    !hasPassword &&
    (credentials.length === 0 || activeAddReauthMethod !== 'key');

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const token = params.get('webauthn_reauth');
    const err = params.get('webauthn_reauth_error');
    if (!token && !err) return;

    const target = window.sessionStorage.getItem('bc_google_reauth_target');
    if (target === 'totp') return;
    window.sessionStorage.removeItem('bc_google_reauth_target');

    params.delete('webauthn_reauth');
    params.delete('webauthn_reauth_error');
    const nextSearch = params.toString();
    const nextUrl = `${window.location.pathname}${
      nextSearch ? `?${nextSearch}` : ''
    }${window.location.hash}`;
    window.history.replaceState({}, '', nextUrl);

    if (token) {
      if (target === 'webauthn:totp') {
        setAddReauthMethod('totp');
      } else if (target === 'webauthn:recovery') {
        setAddReauthMethod('recovery');
      }
      setGoogleReauthToken(token);
      setMode({ kind: 'add' });
    } else if (err) {
      AppToaster.show({
        message: intl.get('webauthn.google_reauth_failed'),
        intent: Intent.DANGER,
      });
    }
  }, []);

  const toIdle = () => {
    setMode({ kind: 'idle' });
    setKeyName('');
    setPassword('');
    setTotpCode('');
    setRecoveryCode('');
    setAddReauthMethod(null);
    setDeleteReauthMethod('key');
    setGoogleReauthToken(null);
  };

  const handleGoogleReauthStart = async () => {
    try {
      const target =
        hasExistingMfa && activeAddReauthMethod === 'totp'
          ? 'webauthn:totp'
          : hasExistingMfa && activeAddReauthMethod === 'recovery'
            ? 'webauthn:recovery'
            : 'webauthn';
      window.sessionStorage.setItem('bc_google_reauth_target', target);
      const { redirectUrl } = await startGoogleReauth();
      window.location.assign(redirectUrl);
    } catch (error) {
      window.sessionStorage.removeItem('bc_google_reauth_target');
      showError(error);
    }
  };

  const handleAddSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    const trimmed = keyName.trim();
    if (!trimmed) return;
    if (hasPassword && !password) return;
    if (needsGoogleReauth && !googleReauthToken) return;
    if (hasExistingMfa && activeAddReauthMethod === 'totp' && !totpCode.trim())
      return;
    if (
      hasExistingMfa &&
      activeAddReauthMethod === 'recovery' &&
      !recoveryCode.trim()
    )
      return;
    setRegistering(true);
    try {
      let reauthPayload: {
        password?: string;
        googleReauthToken?: string;
        code?: string;
        recoveryCode?: string;
        reauthChallengeToken?: string;
        reauthCredentialJson?: string;
      } = hasPassword ? { password } : {};

      if (needsGoogleReauth && googleReauthToken) {
        reauthPayload = { ...reauthPayload, googleReauthToken };
      }

      if (hasExistingMfa) {
        if (activeAddReauthMethod === 'totp') {
          reauthPayload = { ...reauthPayload, code: totpCode.trim() };
        } else if (activeAddReauthMethod === 'recovery') {
          reauthPayload = {
            ...reauthPayload,
            recoveryCode: recoveryCode.trim(),
          };
        } else {
          const reauthOpts = await startRegReauth();
          const assertion = await startAuthentication({
            optionsJSON: JSON.parse(reauthOpts.optionsJson),
          });
          reauthPayload = {
            ...reauthPayload,
            reauthChallengeToken: reauthOpts.challengeToken,
            reauthCredentialJson: JSON.stringify(assertion),
          };
        }
      }

      const options = await startReg(reauthPayload);
      setGoogleReauthToken(null);
      const attestation = await startRegistration({
        optionsJSON: JSON.parse(options.optionsJson),
      });
      const res = await confirmReg({
        challengeToken: options.challengeToken,
        name: trimmed,
        credentialJson: JSON.stringify(attestation),
      });
      AppToaster.show({
        message: intl.get('webauthn.added_success'),
        intent: Intent.SUCCESS,
      });
      if (res.recoveryCodes?.length) {
        setPassword('');
        setTotpCode('');
        setRecoveryCode('');
        setAddReauthMethod(null);
        setMode({ kind: 'codes', codes: res.recoveryCodes });
      } else {
        toIdle();
      }
    } catch (error: unknown) {
      const errName = (error as { name?: string })?.name;
      if (errName === 'NotAllowedError' || errName === 'AbortError') {
        AppToaster.show({
          message: intl.get('webauthn.prompt_cancelled'),
          intent: Intent.WARNING,
        });
      } else {
        // Clear the Google proof when the server signals it expired or was rejected
        // so the user can restart Google reauthentication without cancelling.
        if (
          getTwoFactorErrorType(error) ===
          TWO_FACTOR_ERROR_TYPES.WEBAUTHN_GOOGLE_REAUTH_REQUIRED
        ) {
          setGoogleReauthToken(null);
        }
        showError(error);
      }
    } finally {
      setRegistering(false);
    }
  };

  const handleRenameSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (mode.kind !== 'rename' || !keyName.trim()) return;
    try {
      await renameCred({ id: mode.credential.id, name: keyName.trim() });
      AppToaster.show({
        message: intl.get('webauthn.renamed_success'),
        intent: Intent.SUCCESS,
      });
      toIdle();
    } catch (error) {
      showError(error);
    }
  };

  const handleDeleteSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (mode.kind !== 'delete') return;
    if (hasPassword && !password) return;
    if (deleteReauthMethod === 'totp' && !totpCode.trim()) return;
    if (deleteReauthMethod === 'recovery' && !recoveryCode.trim()) return;
    setDeleting(true);
    try {
      const basePayload = hasPassword ? { password } : {};
      if (deleteReauthMethod === 'totp') {
        await deleteCred({
          id: mode.credential.id,
          ...basePayload,
          code: totpCode.trim(),
        });
      } else if (deleteReauthMethod === 'recovery') {
        await deleteCred({
          id: mode.credential.id,
          ...basePayload,
          recoveryCode: recoveryCode.trim(),
        });
      } else {
        const options = await startDelete({ id: mode.credential.id });
        const assertion = await startAuthentication({
          optionsJSON: JSON.parse(options.optionsJson),
        });
        await deleteCred({
          id: mode.credential.id,
          ...basePayload,
          challengeToken: options.challengeToken,
          credentialJson: JSON.stringify(assertion),
        });
      }
      AppToaster.show({
        message: intl.get('webauthn.removed_success'),
        intent: Intent.SUCCESS,
      });
      toIdle();
    } catch (error: unknown) {
      const errName = (error as { name?: string })?.name;
      if (errName === 'NotAllowedError' || errName === 'AbortError') {
        AppToaster.show({
          message: intl.get('webauthn.prompt_cancelled'),
          intent: Intent.WARNING,
        });
      } else {
        showError(error);
      }
    } finally {
      setDeleting(false);
    }
  };

  const handleRegenerateSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (hasPassword && !password) return;
    setRegenerating(true);
    try {
      const options = await startRecovery();
      const assertion = await startAuthentication({
        optionsJSON: JSON.parse(options.optionsJson),
      });
      const res = await confirmRecovery({
        ...(hasPassword ? { password } : {}),
        challengeToken: options.challengeToken,
        credentialJson: JSON.stringify(assertion),
      });
      setPassword('');
      setMode({ kind: 'codes', codes: res.recoveryCodes });
    } catch (error: unknown) {
      const errName = (error as { name?: string })?.name;
      if (errName === 'NotAllowedError' || errName === 'AbortError') {
        AppToaster.show({
          message: intl.get('webauthn.prompt_cancelled'),
          intent: Intent.WARNING,
        });
      } else {
        showError(error);
      }
    } finally {
      setRegenerating(false);
    }
  };

  if (isLoading) {
    return <Spinner size={30} />;
  }

  return (
    <Root data-testId="webauthn-settings">
      <Header>
        <h3>{intl.get('webauthn.title')}</h3>
        {credentials.length > 0 ? (
          <Tag intent={Intent.SUCCESS} minimal>
            {intl.get('webauthn.keys_count', { count: credentials.length })}
          </Tag>
        ) : (
          <Tag minimal>{intl.get('two_factor.not_enabled')}</Tag>
        )}
      </Header>

      {mode.kind === 'codes' && (
        <TwoFactorRecoveryCodes codes={mode.codes} onDone={toIdle} />
      )}

      {mode.kind === 'add' && needsGoogleReauth && !googleReauthToken && (
        <div>
          <Text className={Classes.TEXT_MUTED}>
            {intl.get('webauthn.google_reauth_hint')}
          </Text>
          <Actions>
            {googleReauthAvailable && (
              <Button
                intent={Intent.PRIMARY}
                loading={isStartingGoogleReauth}
                onClick={handleGoogleReauthStart}
                data-testId="webauthn-google-reauth-start"
              >
                {intl.get('webauthn.google_reauth_button')}
              </Button>
            )}
            {credentials.length > 0 && (
              <Button
                minimal
                small
                onClick={() => setAddReauthMethod('key')}
                disabled={isStartingGoogleReauth}
              >
                {intl.get('webauthn.use_existing_key_instead')}
              </Button>
            )}
            <Button onClick={toIdle} disabled={isStartingGoogleReauth}>
              {intl.get('cancel')}
            </Button>
          </Actions>
        </div>
      )}

      {mode.kind === 'add' &&
        (!needsGoogleReauth || Boolean(googleReauthToken)) && (
          <form onSubmit={handleAddSubmit}>
            <Text className={Classes.TEXT_MUTED}>
              {intl.get(
                hasExistingMfa
                  ? activeAddReauthMethod === 'totp'
                    ? 'webauthn.add_reauth_totp_hint'
                    : activeAddReauthMethod === 'recovery'
                      ? 'webauthn.add_reauth_recovery_hint'
                      : 'webauthn.add_reauth_key_hint'
                  : googleReauthToken
                    ? 'webauthn.google_reauth_verified_hint'
                    : 'webauthn.add_hint',
              )}
            </Text>
            <FormGroup label={intl.get('webauthn.key_name_label')}>
              <InputGroup
                value={keyName}
                onChange={(e) => setKeyName(e.target.value)}
                placeholder={intl.get('webauthn.key_name_placeholder')}
                maxLength={100}
                autoFocus
                data-testId="webauthn-add-name"
              />
            </FormGroup>
            {hasPassword && (
              <FormGroup label={intl.get('password')}>
                <InputGroup
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  autoComplete="current-password"
                  data-testId="webauthn-add-password"
                />
              </FormGroup>
            )}
            {hasExistingMfa && activeAddReauthMethod === 'totp' && (
              <FormGroup label={intl.get('two_factor.code_label')}>
                <InputGroup
                  value={totpCode}
                  onChange={(e) => setTotpCode(e.target.value)}
                  autoComplete="one-time-code"
                  inputMode="numeric"
                  maxLength={10}
                  data-testId="webauthn-add-totp-code"
                />
              </FormGroup>
            )}
            {hasExistingMfa && activeAddReauthMethod === 'recovery' && (
              <FormGroup label={intl.get('two_factor.recovery_code_label')}>
                <InputGroup
                  value={recoveryCode}
                  onChange={(e) => setRecoveryCode(e.target.value)}
                  placeholder="xxxx-xxxx-xxxx-xxxx"
                  maxLength={64}
                  data-testId="webauthn-add-recovery-code"
                />
              </FormGroup>
            )}
            {hasExistingMfa && (
              <Actions>
                {credentials.length > 0 && activeAddReauthMethod !== 'key' && (
                  <Button
                    minimal
                    small
                    onClick={() => {
                      setTotpCode('');
                      setRecoveryCode('');
                      setAddReauthMethod('key');
                    }}
                    disabled={registering}
                  >
                    {intl.get('webauthn.use_existing_key_instead')}
                  </Button>
                )}
                {totpEnabled && activeAddReauthMethod !== 'totp' && (
                  <Button
                    minimal
                    small
                    onClick={() => {
                      setRecoveryCode('');
                      setAddReauthMethod('totp');
                    }}
                    disabled={registering}
                  >
                    {intl.get('webauthn.use_totp_code_instead')}
                  </Button>
                )}
                {recoveryCodesRemaining > 0 &&
                  activeAddReauthMethod !== 'recovery' && (
                    <Button
                      minimal
                      small
                      onClick={() => {
                        setTotpCode('');
                        setAddReauthMethod('recovery');
                      }}
                      disabled={registering}
                      data-testId="webauthn-add-use-recovery"
                    >
                      {intl.get('webauthn.use_recovery_code_instead')}
                    </Button>
                  )}
              </Actions>
            )}
            <Actions>
              <Button
                type="submit"
                icon={<KeyIcon />}
                intent={Intent.PRIMARY}
                loading={registering}
                disabled={
                  !keyName.trim() ||
                  (hasPassword && !password) ||
                  (hasExistingMfa &&
                    activeAddReauthMethod === 'totp' &&
                    !totpCode.trim()) ||
                  (hasExistingMfa &&
                    activeAddReauthMethod === 'recovery' &&
                    !recoveryCode.trim())
                }
                data-testId="webauthn-add-confirm"
              >
                {intl.get('webauthn.register_button')}
              </Button>
              <Button onClick={toIdle} disabled={registering}>
                {intl.get('cancel')}
              </Button>
            </Actions>
          </form>
        )}

      {mode.kind === 'rename' && (
        <form onSubmit={handleRenameSubmit}>
          <FormGroup label={intl.get('webauthn.key_name_label')}>
            <InputGroup
              value={keyName}
              onChange={(e) => setKeyName(e.target.value)}
              maxLength={100}
              autoFocus
              data-testId="webauthn-rename-input"
            />
          </FormGroup>
          <Actions>
            <Button
              type="submit"
              intent={Intent.PRIMARY}
              loading={isRenaming}
              disabled={!keyName.trim()}
            >
              {intl.get('save')}
            </Button>
            <Button onClick={toIdle} disabled={isRenaming}>
              {intl.get('cancel')}
            </Button>
          </Actions>
        </form>
      )}

      {mode.kind === 'delete' && (
        <form onSubmit={handleDeleteSubmit}>
          <Text className={Classes.TEXT_MUTED}>
            {intl.get(
              deleteReauthMethod === 'totp'
                ? 'webauthn.remove_totp_hint'
                : deleteReauthMethod === 'recovery'
                  ? 'webauthn.remove_recovery_hint'
                  : hasPassword
                    ? 'webauthn.remove_hint'
                    : 'webauthn.remove_key_only_hint',
              { name: mode.credential.name },
            )}
          </Text>
          {hasPassword && (
            <FormGroup label={intl.get('password')}>
              <InputGroup
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete="current-password"
                autoFocus
                data-testId="webauthn-delete-password"
              />
            </FormGroup>
          )}
          {deleteReauthMethod === 'totp' && (
            <FormGroup label={intl.get('two_factor.code_label')}>
              <InputGroup
                value={totpCode}
                onChange={(e) => setTotpCode(e.target.value)}
                autoComplete="one-time-code"
                inputMode="numeric"
                maxLength={10}
                data-testId="webauthn-delete-totp-code"
              />
            </FormGroup>
          )}
          {deleteReauthMethod === 'recovery' && (
            <FormGroup label={intl.get('two_factor.recovery_code_label')}>
              <InputGroup
                value={recoveryCode}
                onChange={(e) => setRecoveryCode(e.target.value)}
                placeholder="xxxx-xxxx-xxxx-xxxx"
                maxLength={64}
                data-testId="webauthn-delete-recovery-code"
              />
            </FormGroup>
          )}
          <Actions>
            {deleteReauthMethod !== 'key' && supported && (
              <Button
                minimal
                small
                onClick={() => {
                  setTotpCode('');
                  setRecoveryCode('');
                  setDeleteReauthMethod('key');
                }}
                disabled={deleting}
              >
                {intl.get('webauthn.use_existing_key_instead')}
              </Button>
            )}
            {totpEnabled && deleteReauthMethod !== 'totp' && (
              <Button
                minimal
                small
                onClick={() => {
                  setRecoveryCode('');
                  setDeleteReauthMethod('totp');
                }}
                disabled={deleting}
              >
                {intl.get('webauthn.use_totp_code_instead')}
              </Button>
            )}
            {recoveryCodesRemaining > 0 &&
              deleteReauthMethod !== 'recovery' && (
                <Button
                  minimal
                  small
                  onClick={() => {
                    setTotpCode('');
                    setDeleteReauthMethod('recovery');
                  }}
                  disabled={deleting}
                  data-testId="webauthn-delete-use-recovery"
                >
                  {intl.get('webauthn.use_recovery_code_instead')}
                </Button>
              )}
          </Actions>
          <Actions>
            <Button
              type="submit"
              intent={Intent.DANGER}
              loading={deleting}
              disabled={
                (hasPassword && !password) ||
                (deleteReauthMethod === 'key' && !supported) ||
                (deleteReauthMethod === 'totp' && !totpCode.trim()) ||
                (deleteReauthMethod === 'recovery' && !recoveryCode.trim())
              }
              data-testId="webauthn-delete-confirm"
            >
              {deleteReauthMethod === 'key'
                ? intl.get('webauthn.remove_with_key_button')
                : intl.get('webauthn.remove_button')}
            </Button>
            <Button onClick={toIdle} disabled={deleting}>
              {intl.get('cancel')}
            </Button>
          </Actions>
        </form>
      )}

      {mode.kind === 'regenerate' && (
        <form onSubmit={handleRegenerateSubmit}>
          <Text className={Classes.TEXT_MUTED}>
            {intl.get(
              hasPassword
                ? 'webauthn.regenerate_hint'
                : 'webauthn.regenerate_key_only_hint',
            )}
          </Text>
          {hasPassword && (
            <FormGroup label={intl.get('password')}>
              <InputGroup
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete="current-password"
                autoFocus
                data-testId="webauthn-regenerate-password"
              />
            </FormGroup>
          )}
          <Actions>
            <Button
              type="submit"
              icon={<KeyIcon />}
              intent={Intent.PRIMARY}
              loading={regenerating}
              disabled={(hasPassword && !password) || !supported}
              data-testId="webauthn-regenerate-confirm"
            >
              {intl.get('webauthn.regenerate_confirm_button')}
            </Button>
            <Button onClick={toIdle} disabled={regenerating}>
              {intl.get('cancel')}
            </Button>
          </Actions>
        </form>
      )}

      {mode.kind === 'idle' && (
        <>
          <Text className={Classes.TEXT_MUTED}>
            {intl.get('webauthn.description')}
          </Text>

          {credentials.length > 0 && (
            <Text className={Classes.TEXT_MUTED}>
              {intl.get('two_factor.recovery_codes_remaining', {
                count: recoveryCodesRemaining,
              })}
            </Text>
          )}

          {credentials.length > 0 && (
            <KeyList>
              {credentials.map((cred) => (
                <KeyRow key={cred.id} data-testId={`webauthn-key-${cred.id}`}>
                  <KeyInfo>
                    <KeyNameRow>
                      <strong>{cred.name}</strong>
                      <Tag minimal>
                        {cred.backedUp || cred.deviceType === 'multiDevice'
                          ? intl.get('webauthn.badge_passkey')
                          : intl.get('webauthn.badge_security_key')}
                      </Tag>
                    </KeyNameRow>
                    <KeyMeta className={Classes.TEXT_MUTED}>
                      {intl.get('webauthn.added_on', {
                        date: moment(cred.createdAt).format('LL'),
                      })}
                      {cred.lastUsedAt
                        ? ` · ${intl.get('webauthn.last_used', {
                            date: moment(cred.lastUsedAt).fromNow(),
                          })}`
                        : ''}
                    </KeyMeta>
                  </KeyInfo>
                  <RowActions>
                    <Button
                      small
                      minimal
                      onClick={() => {
                        setKeyName(cred.name);
                        setMode({ kind: 'rename', credential: cred });
                      }}
                    >
                      {intl.get('webauthn.rename_button')}
                    </Button>
                    <Button
                      small
                      minimal
                      intent={Intent.DANGER}
                      onClick={() => {
                        setPassword('');
                        setTotpCode('');
                        setRecoveryCode('');
                        setDeleteReauthMethod(
                          supported ? 'key' : totpEnabled ? 'totp' : 'recovery',
                        );
                        setMode({ kind: 'delete', credential: cred });
                      }}
                    >
                      {intl.get('webauthn.remove_button')}
                    </Button>
                  </RowActions>
                </KeyRow>
              ))}
            </KeyList>
          )}

          {supported ? (
            <Actions>
              <Button
                icon={<KeyIcon />}
                intent={Intent.PRIMARY}
                onClick={() => {
                  setKeyName('');
                  setPassword('');
                  setTotpCode('');
                  setRecoveryCode('');
                  setAddReauthMethod(null);
                  setMode({ kind: 'add' });
                }}
                data-testId="webauthn-add-start"
              >
                {intl.get('webauthn.add_button')}
              </Button>
              {credentials.length > 0 && (
                <Button
                  onClick={() => {
                    setPassword('');
                    setMode({ kind: 'regenerate' });
                  }}
                  data-testId="webauthn-regenerate-start"
                >
                  {intl.get('two_factor.regenerate_button')}
                </Button>
              )}
            </Actions>
          ) : (
            <Text className={Classes.TEXT_MUTED}>
              {intl.get('webauthn.unsupported_browser')}
            </Text>
          )}
        </>
      )}
    </Root>
  );
}

const Root = styled.div`
  max-width: 560px;
`;

const Header = styled.div`
  display: flex;
  align-items: center;
  gap: 10px;
  margin-bottom: 12px;

  h3 {
    margin: 0;
  }
`;

const Text = styled.p`
  margin: 0 0 12px;
  line-height: 1.5;
`;

const Actions = styled.div`
  display: flex;
  gap: 8px;
  margin-top: 12px;
`;

const KeyList = styled.div`
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin-bottom: 16px;
`;

const KeyRow = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 10px 12px;
  border: 1px solid var(--x-color-border, #d5d5d5);
  border-radius: 4px;
`;

const KeyInfo = styled.div`
  min-width: 0;
`;

const KeyNameRow = styled.div`
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
`;

const KeyMeta = styled.div`
  font-size: 12px;
  margin-top: 3px;
`;

const RowActions = styled.div`
  display: flex;
  gap: 4px;
  flex-shrink: 0;
`;
