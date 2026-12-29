import { getAllCountries } from '@bigcapital/utils';
import { Button, Intent, Classes } from '@blueprintjs/core';
import { x } from '@xstyled/emotion';
import { Form, FormikProps } from 'formik';
import intl from 'react-intl-universal';
import type { SetupOrganizationFormValues } from './SetupOrganization.schema';
import {
  Col,
  Row,
  FFormGroup,
  FInputGroup,
  FSelect,
  FTimezoneSelect,
  FormattedMessage as T,
} from '@/components';
import { getAllCurrenciesOptions } from '@/constants/currencies';
import { getFiscalYear } from '@/constants/fiscalYearOptions';
import { getLanguages } from '@/constants/languagesOptions';
import { useIsDarkMode } from '@/hooks/useDarkMode';

const countries = getAllCountries();

/**
 * Setup organization form.
 */
export function SetupOrganizationForm({
  isSubmitting,
}: FormikProps<SetupOrganizationFormValues>) {
  const isDarkMode = useIsDarkMode();

  return (
    <Form>
      <x.h3
        color={isDarkMode ? 'rgba(255, 255, 255, 0.5)' : '#868f9f'}
        mb="2rem"
        fontWeight={600}
      >
        <T id={'organization_details'} />
      </x.h3>
      <SetupOrganizationFields />

      <x.p
        fontSize={14}
        lineHeight="2.7rem"
        mb={6}
        borderBottom={`1px solid ${isDarkMode ? 'rgba(255, 255, 255, 0.1)' : '#f5f5f5'}`}
        className={Classes.TEXT_MUTED}
      >
        <T id={'setup.organization.note_you_can_change_your_preferences'} />
      </x.p>

      <x.div>
        <Button
          intent={Intent.PRIMARY}
          loading={isSubmitting}
          fill
          large
          type="submit"
        >
          <T id={'save_continue'} />
        </Button>
      </x.div>
    </Form>
  );
}

export function SetupOrganizationFields() {
  const fiscalYears = getFiscalYear();
  const languages = getLanguages();
  const currencies = getAllCurrenciesOptions();

  return (
    <>
      {/* ---------- Organization name ----------  */}
      <FFormGroup
        name={'name'}
        label={intl.get('legal_organization_name')}
        fastField
      >
        <FInputGroup name={'name'} large fastField />
      </FFormGroup>

      {/* ---------- Location ---------- */}
      <FFormGroup
        name={'location'}
        label={intl.get('business_location')}
        fastField
      >
        <FSelect
          name={'location'}
          items={countries}
          valueAccessor={'countryCode'}
          textAccessor={'name'}
          placeholder={<T id={'select_business_location'} />}
          popoverProps={{ minimal: true }}
          buttonProps={{ large: true }}
          fastField
        />
      </FFormGroup>

      <Row>
        <Col xs={6}>
          {/* ----------  Base currency ----------  */}
          <FFormGroup
            name={'baseCurrency'}
            label={intl.get('base_currency')}
            fastField
          >
            <FSelect
              name={'baseCurrency'}
              items={currencies}
              popoverProps={{ minimal: true }}
              valueAccessor={'key'}
              textAccessor={'name'}
              placeholder={<T id={'select_base_currency'} />}
              buttonProps={{ large: true }}
              fastField
            />
          </FFormGroup>
        </Col>

        {/* ---------- Language ---------- */}
        <Col xs={6}>
          <FFormGroup name={'language'} label={intl.get('language')} fastField>
            <FSelect
              name={'language'}
              items={languages}
              valueAccessor={'value'}
              textAccessor={'name'}
              placeholder={<T id={'select_language'} />}
              popoverProps={{ minimal: true }}
              buttonProps={{ large: true }}
              fastField
            />
          </FFormGroup>
        </Col>
      </Row>

      {/* --------- Fiscal Year ----------- */}
      <FFormGroup name={'fiscalYear'} label={intl.get('fiscal_year')} fastField>
        <FSelect
          name={'fiscalYear'}
          items={fiscalYears}
          valueAccessor={'key'}
          textAccessor={'name'}
          placeholder={<T id={'select_fiscal_year'} />}
          popoverProps={{ minimal: true }}
          buttonProps={{ large: true }}
          fastField
        />
      </FFormGroup>

      {/* ----------  Time zone ----------  */}
      <FFormGroup name={'timezone'} label={intl.get('time_zone')}>
        <FTimezoneSelect
          name={'timezone'}
          valueDisplayFormat="composite"
          showLocalTimezone={true}
          placeholder={intl.get('select_time_zone')}
          popoverProps={{ minimal: true }}
          buttonProps={{
            alignText: 'left',
            fill: true,
            large: true,
          }}
        />
      </FFormGroup>
    </>
  );
}
