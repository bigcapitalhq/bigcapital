import { camelToSnakeCase } from '@bigcapital/sdk-ts';
import { Button, Callout, Intent, Switch } from '@blueprintjs/core';
import { LockIcon } from '@blueprintjs/icons/next';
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
import {
  useInteractionView,
  useTrackInteraction,
} from '@/hooks/useTrackInteraction';
import { useAbilityContext } from '@/hooks/utils/useAbilityContext';

/**
 * Shows locked features as off without changing the stored Formik value.
 */
function FeatureSwitch({
  name,
}: {
  name: keyof FeaturesFormValues['features'];
}) {
  const { lockedFeatures } = useFeaturesFormContext();
  const field = `features.${name}`;
  const feature = camelToSnakeCase(name);
  const label = <T id={`features.${feature}`} />;

  return (
    <FFormGroup
      name={field}
      inline
      helperText={<T id={`features.${feature}.helper_text`} />}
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

  const track = useTrackInteraction();
  const offer = isSelfHosted && lockedFeatures.size > 0;
  useInteractionView(
    'Feature restriction encountered',
    lockedFeatures.size > 0,
    'features',
  );
  useInteractionView('Upgrade prompt viewed', offer, 'features');

  /** Track intentional navigation to license activation. */
  function onUpgrade() {
    track('Upgrade clicked', { surface: 'features' });
  }

  /**
   * Returns to the previous page without saving edits.
   */
  const handleCloseClick = () => {
    history.go(-1);
  };

  return (
    <Form>
      {offer && (
        <Callout icon={<LockIcon />} style={{ marginBottom: 20 }}>
          <T id="enterprise.locked" />{' '}
          {ability.can(
            PreferencesAbility.Mutate,
            AbilitySubject.Preferences,
          ) && (
            <Link to="/preferences/enterprise" onClick={onUpgrade}>
              <T id="enterprise.activate" />
            </Link>
          )}
        </Callout>
      )}

      {/* ----------- Landed Cost ----------- */}
      <FeatureSwitch name="landedCost" />

      {/* ----------- Sales Tax ----------- */}
      <FeatureSwitch name="salesTax" />

      {/* ----------- SMS Notifications ----------- */}
      <FeatureSwitch name="smsNotifications" />

      {/* ----------- Recurring Journals ----------- */}
      <FeatureSwitch name="recurringJournals" />

      {/* ----------- Budgeting ----------- */}
      <FeatureSwitch name="budgeting" />

      {/* ----------- Batch Tracking ----------- */}
      <FeatureSwitch name="batchTracking" />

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
