import intl from 'react-intl-universal';
import * as Yup from 'yup';

/** Values for setup organization / create workspace forms (matches Yup schema fields). */
export interface SetupOrganizationFormValues {
  name: string;
  location: string;
  baseCurrency: string;
  language: string;
  fiscalYear: string;
  timezone: string;
}

export const initialOrganizationValues: SetupOrganizationFormValues = {
  name: '',
  location: '',
  baseCurrency: '',
  language: 'en',
  fiscalYear: '',
  timezone: '',
};

// Retrieve the setup organization form validation.
export const getSetupOrganizationValidation = () =>
  Yup.object().shape({
    name: Yup.string().required().label(intl.get('organization_name_')),
    location: Yup.string()
      .required()
      .label(intl.get('setup.organization.location')),
    baseCurrency: Yup.string().required().label(intl.get('base_currency_')),
    language: Yup.string().required().label(intl.get('language')),
    fiscalYear: Yup.string().required().label(intl.get('fiscal_year_')),
    timezone: Yup.string().required().label(intl.get('time_zone_')),
  });
