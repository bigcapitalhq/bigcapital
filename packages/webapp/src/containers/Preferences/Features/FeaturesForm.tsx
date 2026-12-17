import { camelToSnakeCase } from '@bigcapital/sdk-ts';
import { Button, Callout, Intent, Switch, Tag } from '@blueprintjs/core';
import { Form, useFormikContext } from 'formik';
import { Link, useHistory } from 'react-router-dom';
import { useFeaturesFormContext } from './FeaturesFormProvider';
import type { FeaturesFormValues } from './types';
import {
  FormattedMessage as T,
  CardFooterActions,
  FFormGroup,
  FSwitch,
} from '@/components';
import { AbilitySubject, PreferencesAbility } from '@/constants/abilityOption';
import { useAbilityContext } from '@/hooks/utils/useAbilityContext';

/** Shows locked features as off without changing the stored Formik value. */
function FeatureSwitch({
  name,
  enterprise = false,
}: {
  enterprise?: boolean;
  name: keyof FeaturesFormValues['features'];
}) {
  const { lockedFeatures, isSelfHosted } = useFeaturesFormContext();
  const field = `features.${name}`;
  const feature = camelToSnakeCase(name);
  const label = <T id={`features.${feature}`} />;

  return (
    <FFormGroup
      name={field}
      inline
      helperText={
        <>
          {isSelfHosted && enterprise && (
            <Tag
              minimal
              intent={Intent.PRIMARY}
              style={{ fontSize: 11, marginInlineEnd: 6 }}
            >
              <T id="enterprise.title" />
            </Tag>
          )}
          <T id={`features.${feature}.helper_text`} />
        </>
      }
    >
      {lockedFeatures.has(feature) ? (
        <Switch
          id={field}
          name={field}
          labelElement={label}
          large
          disabled
          checked={false}
        />
      ) : (
        <FSwitch name={field} labelElement={label} large />
      )}
    </FFormGroup>
  );
}

/**
 * Features preferences form.
 */
export function FeaturesForm() {
  const history = useHistory();
  const { isSubmitting } = useFormikContext<FeaturesFormValues>();
  const { lockedFeatures, isSelfHosted } = useFeaturesFormContext();
  const ability = useAbilityContext();

  /** Returns to the previous page without saving edits. */
  const handleCloseClick = () => {
    history.go(-1);
  };

  return (
    <Form>
      {isSelfHosted && lockedFeatures.size > 0 && (
        <Callout icon="lock" style={{ marginBottom: 20 }}>
          <T id="enterprise.locked" />{' '}
          {ability.can(
            PreferencesAbility.Mutate,
            AbilitySubject.Preferences,
          ) && (
            <Link to="/preferences/enterprise">
              <T id="enterprise.activate" />
            </Link>
          )}
        </Callout>
      )}

      {/* ----------- Landed Cost ----------- */}
      <FeatureSwitch name="landedCost" enterprise />

      {/* ----------- Sales Tax ----------- */}
      <FeatureSwitch name="salesTax" />

      {/* ----------- SMS Notifications ----------- */}
      <FeatureSwitch name="smsNotifications" />

      {/* ----------- Recurring Journals ----------- */}
      <FeatureSwitch name="recurringJournals" enterprise />

      {/* ----------- Budgeting ----------- */}
      <FeatureSwitch name="budgeting" enterprise />

      {/* ----------- Batch Tracking ----------- */}
      <FeatureSwitch name="batchTracking" enterprise />

      <CardFooterActions>
        <Button intent={Intent.PRIMARY} loading={isSubmitting} type="submit">
          <T id={'save'} />
        </Button>
        <Button disabled={isSubmitting} onClick={handleCloseClick}>
          <T id={'close'} />
        </Button>
      </CardFooterActions>
    </Form>
  );
}
