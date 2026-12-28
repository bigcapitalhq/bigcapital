import { Button, Classes, Intent } from '@blueprintjs/core';
import {
  ArrowUpRightIcon,
  CircleCheckIcon,
  CircleIcon,
  KeyIcon,
} from '@blueprintjs/icons/next';
import { Form, Formik } from 'formik';
import { useEffect, useState } from 'react';
import intl from 'react-intl-universal';
import { Link, Redirect } from 'react-router-dom';
import styled from 'styled-components';
import { PreferencesPageLoader } from '../PreferencesPageLoader';
import type { FormikHelpers, FormikProps } from 'formik';
import { FFormGroup, FInputGroup } from '@/components';
import { AbilitySubject, PreferencesAbility } from '@/constants/abilityOption';
import { CLASSES, NS } from '@/constants/classes';
import { useDashboardMeta, useUpdateEnterpriseLicense } from '@/hooks/query';
import {
  useAuthOrganizationId,
  useChangePreferencesPageTitle,
} from '@/hooks/state';
import {
  useInteractionView,
  useTrackInteraction,
} from '@/hooks/useTrackInteraction';
import { useAbilityContext } from '@/hooks/utils/useAbilityContext';

/**
 * Shows license management only to self-hosted users who can edit preferences.
 */
export default function EnterprisePage() {
  const { data: meta, isPending } = useDashboardMeta();
  const ability = useAbilityContext();
  const organizationId = useAuthOrganizationId();
  const changeTitle = useChangePreferencesPageTitle();
  const track = useTrackInteraction();
  const canManage = ability.can(
    PreferencesAbility.Mutate,
    AbilitySubject.Preferences,
  );
  useInteractionView(
    'Upgrade prompt viewed',
    meta?.isBigcapitalCloud === false &&
      !meta.enterpriseLicenseActive &&
      canManage,
    'license',
  );

  /** Distinguish license acquisition from portal visits by existing subscribers. */
  function onPortalClick() {
    if (!meta?.enterpriseLicenseActive)
      track('Upgrade clicked', { surface: 'license' });
  }

  /**
   * Sets the heading for the Enterprise preferences page.
   */
  function setPageTitle() {
    changeTitle(intl.get('enterprise.title'));
  }
  useEffect(setPageTitle, [changeTitle]);

  if (isPending) return <PreferencesPageLoader />;
  if (meta?.isBigcapitalCloud !== false || !canManage) {
    return <Redirect to="/preferences/general" />;
  }

  const active = meta.enterpriseLicenseActive;
  return (
    <div className={CLASSES.PREFERENCES_PAGE_INSIDE_CONTENT}>
      <div style={{ padding: 25 }}>
        <LicensePanel key={organizationId}>
          <header>
            <h3 className={Classes.HEADING}>
              {intl.get('enterprise.license')}
            </h3>
            <span
              role="status"
              className={active ? 'status enabled' : 'status'}
            >
              {active ? (
                <CircleCheckIcon size={13} />
              ) : (
                <CircleIcon size={13} />
              )}
              {intl.get(active ? 'enterprise.enabled' : 'enterprise.disabled')}
            </span>
          </header>
          {active ? (
            <ActiveLicense />
          ) : (
            <section>
              <p className={Classes.TEXT_MUTED}>
                {intl.get('enterprise.description')}
              </p>
              <LicenseForm />
            </section>
          )}
          <footer>
            {!active && <>{intl.get('enterprise.get_license_prefix')} </>}
            <a
              className={`${Classes.BUTTON} ${Classes.SMALL} ${Classes.MINIMAL} ${Classes.INTENT_PRIMARY}`}
              onClick={onPortalClick}
              href="https://license.bigcapital.app/"
              target="_blank"
              rel="noopener noreferrer"
            >
              <span className={Classes.BUTTON_TEXT}>
                {intl.get('enterprise.portal')}
              </span>
              <ArrowUpRightIcon size={12} aria-hidden="true" />
            </a>
          </footer>
        </LicensePanel>
      </div>
    </div>
  );
}

/**
 * Keeps server-wide revocation separate from organization feature settings.
 */
function ActiveLicense() {
  const [confirming, setConfirming] = useState(false);

  /**
   * Requires a second, explicit submission before removing the license.
   */
  function startRevocation() {
    setConfirming(true);
  }

  /**
   * Discards the confirmation form and its key.
   */
  function cancelRevocation() {
    setConfirming(false);
  }

  return (
    <section data-testId="enterprise-license-active">
      <p className={Classes.TEXT_MUTED}>{intl.get('enterprise.active')}</p>
      <div className="actions">
        <Link
          className={`${Classes.BUTTON} ${Classes.INTENT_PRIMARY}`}
          to="/preferences/features"
        >
          {intl.get('enterprise.manage_features')}
        </Link>
        {!confirming && (
          <Button minimal intent={Intent.DANGER} onClick={startRevocation}>
            {intl.get('enterprise.revoke')}
          </Button>
        )}
      </div>
      {confirming && (
        <div className="confirmation">
          <h4 className={Classes.HEADING}>
            {intl.get('enterprise.confirm_title')}
          </h4>
          <p>{intl.get('enterprise.confirm_description')}</p>
          <LicenseForm onCancel={cancelRevocation} />
        </div>
      )}
    </section>
  );
}

interface LicenseFormValues {
  licenseKey: string;
}

/**
 * Validates a key and keeps invalid keys editable for another attempt.
 */
function LicenseForm({ onCancel }: { onCancel?: () => void }) {
  const revoke = !!onCancel;
  const validation = useUpdateEnterpriseLicense(revoke);

  /**
   * Submits a nonempty key once and attaches validation failures to the field.
   */
  async function submitLicense(
    { licenseKey }: LicenseFormValues,
    { setFieldError }: FormikHelpers<LicenseFormValues>,
  ) {
    const key = licenseKey.trim();
    if (!key || validation.isPending) return;

    try {
      const { valid } = await validation.mutateAsync(key);
      if (!valid)
        setFieldError(
          'licenseKey',
          intl.get(revoke ? 'enterprise.mismatch' : 'enterprise.invalid'),
        );
    } catch {
      setFieldError(
        'licenseKey',
        intl.get(
          revoke ? 'enterprise.revoke_error' : 'enterprise.validation_error',
        ),
      );
    } finally {
      // Keep the submitted key out of the mutation cache after each attempt.
      validation.reset();
    }
  }

  /**
   * Shows the bound password field and announces errors until the key changes.
   */
  function renderForm({
    values,
    errors,
    isSubmitting,
  }: FormikProps<LicenseFormValues>) {
    const error = errors.licenseKey;
    return (
      <Form>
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
            large
            leftIcon={<KeyIcon />}
            autoComplete="off"
            autoFocus={revoke}
            minLength={1}
            maxLength={256}
            required
            disabled={isSubmitting}
            aria-invalid={!!error}
          />
        </FFormGroup>
        <div className="actions">
          <Button
            data-testId={
              revoke
                ? 'enterprise-license-confirm'
                : 'enterprise-license-activate'
            }
            type="submit"
            intent={revoke ? Intent.DANGER : Intent.PRIMARY}
            disabled={!values.licenseKey.trim()}
            loading={isSubmitting}
          >
            {intl.get(revoke ? 'enterprise.revoke' : 'enterprise.activate')}
          </Button>
          {onCancel && (
            <Button type="button" disabled={isSubmitting} onClick={onCancel}>
              {intl.get('cancel')}
            </Button>
          )}
        </div>
      </Form>
    );
  }

  return (
    <Formik
      initialValues={{ licenseKey: '' }}
      onSubmit={submitLicense}
      validateOnBlur={false}
    >
      {renderForm}
    </Formik>
  );
}

const LicensePanel = styled.article`
  --line: #dce3eb;
  --success: #116b48;
  --badge: #e0f5ea;

  .${NS}-dark & {
    --line: #ffffff26;
    --success: #96eac2;
    --badge: #174b40;
  }

  max-width: 640px;
  border: 1px solid var(--line);
  background: transparent;
  box-shadow: 0 2px 5px #10294c08;
  overflow: hidden;

  header,
  .actions,
  .status {
    display: flex;
    align-items: center;
    gap: 12px;
    flex-wrap: wrap;
  }
  header {
    padding: 22px 24px;
    background: transparent;
    border-bottom: 1px solid var(--line);
  }
  h3 {
    flex: 1 1 180px;
    font-size: 18px;
    margin: 0;
  }
  .status {
    gap: 6px;
    padding: 5px 10px;
    font-size: 12px;
    font-weight: 500;
    border-radius: 20px;
    background: var(--line);
  }
  .enabled {
    color: var(--success);
    background: var(--badge);
  }
  section {
    padding: 24px;
  }
  p {
    line-height: 1.55;
    margin: 0 0 20px;
  }
  .confirmation {
    margin-top: 22px;
    border-top: 1px solid var(--line);
    padding-top: 22px;
  }
  footer {
    padding: 16px 24px;
    border-top: 1px solid var(--line);
    font-size: 13px;
  }
`;
