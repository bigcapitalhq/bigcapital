import React from 'react';
import { AbilitySubject, PreferencesAbility } from './abilityOption';
import type { PreferencesMenuItem } from './types';
import { FormattedMessage as T } from '@/components';
import { Features } from '@/constants/features';

export const PreferencesMenu: PreferencesMenuItem[] = [
  {
    text: <T id={'general'} />,
    disabled: false,
    href: '/preferences/general',
  },
  {
    text: <T id={'appearance.title'} />,
    href: '/preferences/appearance',
  },
  {
    text: 'Branding',
    disabled: false,
    href: '/preferences/branding',
  },
  {
    text: <T id="mail_senders.title" />,
    href: '/preferences/mail-senders',
    permission: {
      subject: AbilitySubject.Preferences,
      ability: PreferencesAbility.Mutate,
    },
  },
  {
    text: <T id="billing" />,
    href: '/preferences/billing',
    cloudOnly: true,
  },
  {
    text: <T id="enterprise.title" />,
    href: '/preferences/enterprise',
    selfHostedOnly: true,
    permission: {
      subject: AbilitySubject.Preferences,
      ability: PreferencesAbility.Mutate,
    },
  },
  {
    text: <T id={'users'} />,
    href: '/preferences/users',
  },
  {
    text: <T id={'security.title'} />,
    href: '/preferences/security',
  },
  {
    text: <T id="sales_channels.title" />,
    href: '/sales-channels/connectors',
    permission: {
      subject: AbilitySubject.Preferences,
      ability: PreferencesAbility.Mutate,
    },
  },
  {
    text: 'Payment Methods',
    href: '/preferences/payment-methods',
  },
  {
    text: <T id={'preferences.estimates'} />,
    href: '/preferences/estimates',
  },
  {
    text: <T id={'preferences.invoices'} />,
    href: '/preferences/invoices',
  },
  {
    text: <T id={'preferences.receipts'} />,
    href: '/preferences/receipts',
  },
  {
    text: <T id={'preferences.creditNotes'} />,
    href: '/preferences/credit-notes',
  },
  {
    text: <T id={'currencies'} />,
    href: '/preferences/currencies',
  },
  {
    text: <T id={'branches.label'} />,
    href: '/preferences/branches',
  },
  {
    text: <T id={'warehouses.label'} />,
    href: '/preferences/warehouses',
  },
  {
    text: <T id={'tracking_categories.label'} />,
    href: '/preferences/tracking-categories',
    feature: Features.TrackingCategories,
  },
  {
    text: <T id={'accountant'} />,
    disabled: false,
    href: '/preferences/accountant',
  },
  {
    text: <T id={'features.label'} />,
    disabled: false,
    href: '/preferences/features',
  },
  {
    text: <T id={'items'} />,
    disabled: false,
    href: '/preferences/items',
  },
  // {
  //   text: 'Integrations',
  //   disabled: false,
  //   href: '/preferences/integrations'
  // },
  {
    text: 'API Keys',
    disabled: false,
    href: '/preferences/api-keys',
  },
  {
    text: <T id={'sms_integration.label'} />,
    disabled: false,
    href: '/preferences/sms-message',
    feature: Features.SmsNotifications,
  },
];
