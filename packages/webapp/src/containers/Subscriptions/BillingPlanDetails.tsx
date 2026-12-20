import { DialogBody, DialogFooter, Icon, Tooltip } from '@blueprintjs/core';
import { useId, useState } from 'react';
import intl from 'react-intl-universal';
import { BillingDialog } from './BillingDialog';
import styles from './BillingSubscription.module.scss';
import type { SubscriptionPlanGroup } from './component/SubscriptionPlan';

const PRICING_URL = 'https://www.bigcapital.app/pricing';

const benefits = [
  {
    label: 'transactions',
    value: 'billing.benefits.unlimited',
    hint: 'billing.benefits.about_transactions',
    description: 'billing.benefits.transactions_description',
    path: 'M3 7h17l-4-4M21 17H4l4 4',
  },
  {
    label: 'users',
    value: 'billing.benefits.unlimited',
    hint: 'billing.benefits.about_users',
    description: 'billing.benefits.users_description',
    path: 'M12 8a3.5 3.5 0 1 1-7 0 3.5 3.5 0 0 1 7 0ZM2 20v-1a5 5 0 0 1 5-5h3a5 5 0 0 1 5 5v1m1-15a3.2 3.2 0 0 1 0 6m2 3a5 5 0 0 1 4 5v1',
  },
  {
    label: 'billing.benefits.organizations',
    value: 'billing.benefits.per_organization',
    hint: 'billing.benefits.about_organizations',
    description: 'billing.benefits.organizations_description',
    path: 'M3 21h18M5 21V3h10v18m0-13h5v13M8.5 7h.3m3 0h.3m-3.6 4h.3m3 0h.3m-3.6 4h.3m3 0h.3',
  },
];

// The catalog provides feature text without IDs. Match the seeded values and
// preserve custom features supplied by an installation.
const featureKeys = new Map([
  ['Unlimited Sale Invoices', 'billing.features.unlimited_sale_invoices'],
  ['Unlimited Bills', 'billing.features.unlimited_bills'],
  ['Unlimited Sale Estimates', 'billing.features.unlimited_sale_estimates'],
  ['Track GST and VAT', 'billing.features.track_gst_and_vat'],
  ['Connect Banks for Automatic Importing', 'billing.features.bank_imports'],
  ['Chart of Accounts', 'chart_of_accounts'],
  ['Manual Journals', 'permissions.manual_journals'],
  ['Basic Financial Reports & Insights', 'billing.features.basic_reports'],
  ['Unlimited User Seats', 'billing.features.unlimited_users'],
  ['Purchase Invoices', 'billing.features.purchase_invoices'],
  ['Multi Currency Transactions', 'billing.features.multi_currency'],
  ['Transactions Locking', 'sidebar.transactions_locaking'],
  ['Inventory Tracking', 'billing.features.inventory_tracking'],
  ['Smart Financial Reports', 'billing.features.smart_reports'],
  ['Advanced Inventory Reports', 'billing.features.inventory_reports'],
  ['Custom User Roles Access', 'billing.features.custom_roles'],
  ['Vendor Credits', 'sidebar_vendor_credits'],
  ['Budgeting', 'billing.features.budgeting'],
  ['Analysis Cost Center', 'billing.features.cost_center_analysis'],
  ['Multiple Branches', 'billing.features.multiple_branches'],
  ['Multiple Warehouses', 'billing.features.multiple_warehouses'],
]);

/** Translate a known Go feature in the current locale, preserving custom labels. */
function getFeatureLabel(text: string) {
  const key = featureKeys.get(text);
  return key ? intl.get(key) : text;
}

/** Highlight what is included in both Go billing cycles. */
export function GoBenefits() {
  const hintId = useId();

  return (
    <dl
      className={styles.rows}
      aria-label={intl.get('billing.benefits.included')}
    >
      {benefits.map(
        /** Pair an included capability with a short explanation and its limit. */
        ({ label, value, path, hint, description }) => (
          <div className={styles.row} key={label}>
            <dt>
              <svg
                aria-hidden="true"
                className={styles.symbol}
                viewBox="0 0 24 24"
              >
                <path d={path} />
              </svg>
              {intl.get(label)}
              <Tooltip
                content={
                  <span id={`${hintId}-${label}`} role="tooltip">
                    {intl.get(description)}
                  </span>
                }
                placement="top"
              >
                <button
                  type="button"
                  className={styles.info}
                  aria-label={intl.get(hint)}
                  aria-describedby={`${hintId}-${label}`}
                >
                  <Icon icon="info-sign" size={11} />
                </button>
              </Tooltip>
            </dt>
            <dd>{intl.get(value)}</dd>
          </div>
        ),
      )}
    </dl>
  );
}

/** Show the features published with the Go plan or link to the full comparison. */
export function PlanDetails({
  plan,
  label,
}: {
  plan?: SubscriptionPlanGroup;
  label: string;
}) {
  const [isOpen, setIsOpen] = useState(false);

  /** Open the catalog details without leaving the billing page. */
  function open() {
    setIsOpen(true);
  }

  /** Return to the current plan and billing interval. */
  function close() {
    setIsOpen(false);
  }

  if (!plan?.features?.length) {
    return (
      <a
        className={styles.link}
        href={PRICING_URL}
        target="_blank"
        rel="noopener noreferrer"
      >
        {label} <Icon icon="arrow-top-right" size={13} />
      </a>
    );
  }

  return (
    <>
      <button type="button" className={styles.link} onClick={open}>
        {label} <Icon icon="chevron-right" size={14} />
      </button>
      <BillingDialog
        isOpen={isOpen}
        onClose={close}
        title={intl.get('billing.features.title')}
        className={styles.dialog}
      >
        <DialogBody>
          <ul className={styles.features}>
            {plan.features.map(
              /** Use the same catalog list for both billing cycles. */
              (feature) => (
                <li key={feature.text}>
                  <Icon icon="tick" intent="success" size={15} />
                  {getFeatureLabel(feature.text)}
                </li>
              ),
            )}
          </ul>
        </DialogBody>
        <DialogFooter
          actions={
            <a href={PRICING_URL} target="_blank" rel="noopener noreferrer">
              {intl.get('billing.features.compare_cloud')}{' '}
              <Icon icon="arrow-top-right" size={13} />
            </a>
          }
        />
      </BillingDialog>
    </>
  );
}

/** Offer both payment and invoice management through the hosted Stripe portal. */
export function BillingPortalLinks({
  onOpen,
  pending,
}: {
  onOpen: () => void;
  pending: boolean;
}) {
  return (
    <div className={styles.rows}>
      <button
        type="button"
        className={styles.row}
        disabled={pending}
        onClick={onOpen}
      >
        <Icon icon="credit-card" size={18} />
        <span>
          <strong>{intl.get('billing.portal.payment_method')}</strong>
          <small>{intl.get('billing.portal.update_in_stripe')}</small>
        </span>
        <Icon icon="arrow-top-right" size={14} />
      </button>
      <button
        type="button"
        className={styles.row}
        disabled={pending}
        onClick={onOpen}
      >
        <Icon icon="document" size={18} />
        <span>
          <strong>{intl.get('billing.portal.invoice_history')}</strong>
          <small>{intl.get('billing.portal.view_and_download')}</small>
        </span>
        <Icon icon="arrow-top-right" size={14} />
      </button>
    </div>
  );
}
