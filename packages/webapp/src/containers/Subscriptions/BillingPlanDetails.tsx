import {
  Dialog,
  DialogBody,
  DialogFooter,
  Icon,
  Tooltip,
} from '@blueprintjs/core';
import { useState } from 'react';
import styles from './BillingSubscription.module.scss';
import type { SubscriptionPlanGroup } from './component/SubscriptionPlan';

const PRICING_URL = 'https://www.bigcapital.app/pricing';

const benefits = [
  {
    label: 'Transactions',
    value: 'Unlimited',
    description:
      'Record as many invoices, bills and other transactions as you need.',
    path: 'M3 7h17l-4-4M21 17H4l4 4',
  },
  {
    label: 'Users',
    value: 'Unlimited',
    description: 'Invite your team and assign roles without paying per user.',
    path: 'M12 8a3.5 3.5 0 1 1-7 0 3.5 3.5 0 0 1 7 0ZM2 20v-1a5 5 0 0 1 5-5h3a5 5 0 0 1 5 5v1m1-15a3.2 3.2 0 0 1 0 6m2 3a5 5 0 0 1 4 5v1',
  },
  {
    label: 'Organizations',
    value: 'Per Organization',
    description: 'Each organization can have unlimited users and transactions.',
    path: 'M3 21h18M5 21V3h10v18m0-13h5v13M8.5 7h.3m3 0h.3m-3.6 4h.3m3 0h.3m-3.6 4h.3m3 0h.3',
  },
];

/** Highlight what is included in both Go billing cycles. */
export function GoBenefits() {
  return (
    <dl className={styles.rows} aria-label="Included with Go">
      {benefits.map(
        /** Pair an included capability with a short explanation and its limit. */
        ({ label, value, path, description }) => (
          <div className={styles.row} key={label}>
            <dt>
              <svg
                aria-hidden="true"
                className={styles.symbol}
                viewBox="0 0 24 24"
              >
                <path d={path} />
              </svg>
              {label}
              <Tooltip content={description} placement="top">
                <button
                  type="button"
                  className={styles.info}
                  aria-label={`About ${label.toLowerCase()}`}
                >
                  <Icon icon="info-sign" size={11} />
                </button>
              </Tooltip>
            </dt>
            <dd>{value}</dd>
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
      <Dialog
        isOpen={isOpen}
        onClose={close}
        title="Included with Bigcapital Go"
        className={styles.dialog}
      >
        <DialogBody>
          <ul className={styles.features}>
            {plan.features.map(
              /** Use the same catalog list for both billing cycles. */
              (feature) => (
                <li key={feature.text}>
                  <Icon icon="tick" intent="success" size={15} />
                  {feature.text}
                </li>
              ),
            )}
          </ul>
        </DialogBody>
        <DialogFooter
          actions={
            <a href={PRICING_URL} target="_blank" rel="noopener noreferrer">
              Compare Cloud plans <Icon icon="arrow-top-right" size={13} />
            </a>
          }
        />
      </Dialog>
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
          <strong>Payment method</strong>
          <small>Update in Stripe</small>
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
          <strong>Invoice history</strong>
          <small>View and download</small>
        </span>
        <Icon icon="arrow-top-right" size={14} />
      </button>
    </div>
  );
}
