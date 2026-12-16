import {
  Button,
  Callout,
  Classes,
  FormGroup,
  InputGroup,
  Intent,
} from '@blueprintjs/core';
import { useEffect, useState } from 'react';
import intl from 'react-intl-universal';
import { Link, Redirect } from 'react-router-dom';
import { PreferencesPageLoader } from '../PreferencesPageLoader';
import type { ChangeEvent, FormEvent } from 'react';
import { Card, Stack } from '@/components';
import { AbilitySubject, PreferencesAbility } from '@/constants/abilityOption';
import { CLASSES } from '@/constants/classes';
import { useDashboardMeta, useValidateEnterpriseLicense } from '@/hooks/query';
import {
  useAuthOrganizationId,
  useChangePreferencesPageTitle,
} from '@/hooks/state';
import { useAbilityContext } from '@/hooks/utils/useAbilityContext';

/** Shows license management only to self-hosted users who can edit preferences. */
export default function EnterprisePage() {
  const { data: meta, isPending } = useDashboardMeta();
  const ability = useAbilityContext();
  const organizationId = useAuthOrganizationId();
  const changeTitle = useChangePreferencesPageTitle();

  /** Sets the heading for the Enterprise preferences page. */
  function setPageTitle() {
    changeTitle(intl.get('enterprise.title'));
  }
  useEffect(setPageTitle, [changeTitle]);

  if (isPending) return <PreferencesPageLoader />;
  if (
    meta?.isBigcapitalCloud !== false ||
    !ability.can(PreferencesAbility.Mutate, AbilitySubject.Preferences)
  ) {
    return <Redirect to="/preferences/general" />;
  }

  return (
    <div className={CLASSES.PREFERENCES_PAGE_INSIDE_CONTENT}>
      <Card style={{ maxWidth: 600, padding: 24 }}>
        <Stack spacing={16}>
          <h3 className={Classes.HEADING}>{intl.get('enterprise.license')}</h3>
          {meta.enterpriseLicenseActive ? (
            <Callout
              intent={Intent.SUCCESS}
              role="status"
              data-testId="enterprise-license-active"
            >
              {intl.get('enterprise.active')}{' '}
              <Link to="/preferences/features">
                {intl.get('enterprise.manage_features')}
              </Link>
            </Callout>
          ) : (
            <LicenseForm key={organizationId} />
          )}
        </Stack>
      </Card>
    </div>
  );
}

/** Validates a key and keeps invalid keys editable for another attempt. */
function LicenseForm() {
  const [key, setKey] = useState('');
  const validation = useValidateEnterpriseLicense();
  const error = validation.isError
    ? intl.get('enterprise.validation_error')
    : validation.data?.valid === false
      ? intl.get('enterprise.invalid')
      : null;

  /** Clears feedback from a previous attempt when the license key changes. */
  function editKey(event: ChangeEvent<HTMLInputElement>) {
    setKey(event.currentTarget.value);
    validation.reset();
  }

  /** Submits a nonempty key once per validation attempt. */
  function activate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (key.trim() && !validation.isPending) validation.mutate(key.trim());
  }

  return (
    <form onSubmit={activate}>
      <p className={Classes.TEXT_MUTED}>{intl.get('enterprise.description')}</p>
      <FormGroup
        label={intl.get('enterprise.key')}
        labelFor="enterprise-license-key"
        intent={error ? Intent.DANGER : Intent.NONE}
        helperText={error && <span role="alert">{error}</span>}
      >
        <InputGroup
          id="enterprise-license-key"
          data-testId="enterprise-license-key"
          type="password"
          autoComplete="off"
          maxLength={4096}
          value={key}
          onChange={editKey}
          required
          disabled={validation.isPending}
          aria-invalid={!!error}
          intent={error ? Intent.DANGER : Intent.NONE}
        />
      </FormGroup>
      <Button
        data-testId="enterprise-license-activate"
        type="submit"
        intent={Intent.PRIMARY}
        disabled={!key.trim()}
        loading={validation.isPending}
      >
        {intl.get('enterprise.activate')}
      </Button>
    </form>
  );
}
