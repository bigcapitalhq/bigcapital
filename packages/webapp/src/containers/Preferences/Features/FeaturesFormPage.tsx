import { Intent } from '@blueprintjs/core';
import { useQueryClient } from '@tanstack/react-query';
import { flatten, unflatten } from 'flat';
import { Formik, FormikHelpers } from 'formik';
import * as FF from 'fp-ts/function';
import { useEffect } from 'react';
import intl from 'react-intl-universal';
import { FeaturesSchema } from './Features.schema';
import { FeaturesForm } from './FeaturesForm';
import { useFeaturesFormContext } from './FeaturesFormProvider';
import { transferObjectOptionsToArray } from './utils';
import type { FeaturesFormValues } from './types';
import { AppToaster } from '@/components';
import {
  withDashboardActions,
  type WithDashboardActionsProps,
} from '@/containers/Dashboard/withDashboardActions';
import { usersKeys } from '@/hooks/query/users/query-keys';
import { transformToForm, transfromToSnakeCase } from '@/utils';

const defaultFormValues = flatten({
  features: {
    landedCost: false,
    smsNotifications: false,
    salesTax: true,
    recurringJournals: false,
    budgeting: true,
    batchTracking: false,
    bankCategorizationSuggestions: false,
  },
}) as FeaturesFormValues;

type FeaturesFormPageInnerProps = Pick<
  WithDashboardActionsProps,
  'changePreferencesPageTitle'
>;

/**
 * Saves only the switches available to the current organization.
 */
function FeaturesFormPageInner({
  changePreferencesPageTitle,
}: FeaturesFormPageInnerProps) {
  const { allSettings, lockedFeatures, saveSettingMutate } =
    useFeaturesFormContext();
  const queryClient = useQueryClient();

  useEffect(() => {
    changePreferencesPageTitle(intl.get('features.label'));
  }, [changePreferencesPageTitle]);

  const initialValues = unflatten({
    ...defaultFormValues,
    ...transformToForm(flatten(allSettings), defaultFormValues),
  }) as FeaturesFormValues;

  /**
   * Preserves saved choices for locked features when editing other switches.
   */
  const handleFormSubmit = (
    values: FeaturesFormValues,
    { setSubmitting }: FormikHelpers<FeaturesFormValues>,
  ) => {
    const options = FF.pipe(
      values,
      transfromToSnakeCase,
      transferObjectOptionsToArray,
    ).filter(
      /**
       * Compares the API setting key with dashboard feature names.
       */
      ({ key }) => !lockedFeatures.has(key),
    );
    setSubmitting(true);

    const onSuccess = () => {
      AppToaster.show({
        message: intl.get('features.saved_success_message'),
        intent: Intent.SUCCESS,
      });
      setSubmitting(false);

      // Refresh the dashboard boot meta so the feature flags reflect the change.
      queryClient.invalidateQueries({ queryKey: usersKeys.dashboardMeta() });
    };
    const onError = () => {
      setSubmitting(false);
    };
    saveSettingMutate({ options }).then(onSuccess).catch(onError);
  };

  return (
    <Formik
      initialValues={initialValues}
      validationSchema={FeaturesSchema}
      onSubmit={handleFormSubmit}
      component={FeaturesForm}
    />
  );
}

export const FeaturesFormPage = FF.pipe(
  FeaturesFormPageInner,
  withDashboardActions,
);
