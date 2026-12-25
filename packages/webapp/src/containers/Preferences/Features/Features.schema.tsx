import * as Yup from 'yup';

const Schema = Yup.object().shape({
  features: Yup.object({
    landedCost: Yup.boolean().nullable(),
    smsNotifications: Yup.boolean().nullable(),
    salesTax: Yup.boolean().nullable(),
    recurringJournals: Yup.boolean().nullable(),
    budgeting: Yup.boolean().nullable(),
    batchTracking: Yup.boolean().nullable(),
    bankCategorizationSuggestions: Yup.boolean().nullable(),
  }),
});

export const FeaturesSchema = Schema;
