import { Button, Callout, Classes, Intent } from '@blueprintjs/core';
import { Form, Formik } from 'formik';
import { useEffect } from 'react';
import intl from 'react-intl-universal';
import { Link, Redirect } from 'react-router-dom';
import { PreferencesPageLoader } from '../PreferencesPageLoader';
import type { FormikHelpers, FormikProps } from 'formik';
import { Card, FFormGroup, FInputGroup, Stack } from '@/components';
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

interface LicenseFormValues {
  licenseKey: string;
}

/** Validates a key and keeps invalid keys editable for another attempt. */
function LicenseForm() {
  const validation = useValidateEnterpriseLicense();

  /** Submits a nonempty key once and attaches validation failures to the field. */
  async function activate(
    { licenseKey }: LicenseFormValues,
    { setFieldError }: FormikHelpers<LicenseFormValues>,
  ) {
    const key = licenseKey.trim();
    if (!key || validation.isPending) return;

    try {
      const { valid } = await validation.mutateAsync(key);
      if (!valid) setFieldError('licenseKey', intl.get('enterprise.invalid'));
    } catch {
      setFieldError('licenseKey', intl.get('enterprise.validation_error'));
    } finally {
      // Keep the submitted key out of the mutation cache after each attempt.
      validation.reset();
    }
  }

  /** Shows the bound password field and announces errors until the key changes. */
  function renderForm({
    values,
    errors,
    isSubmitting,
  }: FormikProps<LicenseFormValues>) {
    const error = errors.licenseKey;
    return (
      <Form>
        <p className={Classes.TEXT_MUTED}>
          {intl.get('enterprise.description')}
        </p>
        <FFormGroup
          name="licenseKey"
          label={intl.get('enterprise.key')}
          labelFor="enterprise-license-key"
          helperText={error && <span role="alert">{error}</span>}
        >
          <FInputGroup
            name="licenseKey"
            id="enterprise-license-key"
            data-testId="enterprise-license-key"
            type="password"
            autoComplete="off"
            minLength={1}
            maxLength={256}
            required
            disabled={isSubmitting}
            aria-invalid={!!error}
          />
        </FFormGroup>
        <Button
          data-testId="enterprise-license-activate"
          type="submit"
          intent={Intent.PRIMARY}
          disabled={!values.licenseKey.trim()}
          loading={isSubmitting}
        >
          {intl.get('enterprise.activate')}
        </Button>
      </Form>
    );
  }

  return (
    <Formik
      initialValues={{ licenseKey: '' }}
      onSubmit={activate}
      validateOnBlur={false}
    >
      {renderForm}
    </Formik>
  );
}
