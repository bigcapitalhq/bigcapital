import {
  Button,
  Checkbox,
  Classes,
  FormGroup,
  InputGroup,
  Intent,
} from '@blueprintjs/core';
import { ArrowsCwIcon } from '@blueprintjs/icons/next';
import { useId, useState } from 'react';
import intl from 'react-intl-universal';
import styles from './SalesChannels.module.scss';
import { useOrganizationToday } from './useOrganizationToday';
import type { ChannelDialogProps } from './SalesChannelsPage';
import type {
  ChannelRecord,
  ChannelRefund,
} from '@/hooks/query/sales-channels/queries';
import type { ChangeEvent, FormEvent } from 'react';
import { AbilitySubject, CreditNoteAction } from '@/constants/abilityOption';
import { DRAWERS } from '@/constants/drawers';
import { useDrawerActions } from '@/hooks/state/dashboard';
import { useAbilityContext } from '@/hooks/utils/useAbilityContext';

interface RefundProps
  extends Pick<ChannelDialogProps, 'busy' | 'submit' | 'close'> {
  record: ChannelRecord;
  active: boolean;
  canRefund: boolean;
  format: (amount: number) => string;
  formatDate: (date: string) => string;
}

interface ReturnProps
  extends Pick<
    RefundProps,
    'record' | 'busy' | 'submit' | 'format' | 'formatDate'
  > {
  refund: ChannelRefund;
  cancel: () => void;
}

/**
 * Records a verified return on its actual payment date without moving money.
 */
function RecordReturn({
  refund,
  record,
  busy,
  submit,
  format,
  formatDate,
  cancel,
}: ReturnProps) {
  const id = useId();
  const today = useOrganizationToday();
  const [date, setDate] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const valid = date >= refund.date && date <= today;

  /**
   * Require a new confirmation when the payment date changes.
   */
  function changeDate(event: ChangeEvent<HTMLInputElement>) {
    setDate(event.currentTarget.value);
    setConfirmed(false);
  }

  /**
   * Bind the confirmation to the currently displayed amount and date.
   */
  function checkReturn(event: ChangeEvent<HTMLInputElement>) {
    setConfirmed(event.currentTarget.checked);
  }

  /**
   * Confirm only the selected refund against the reviewed order revision.
   */
  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !valid || !confirmed) return;
    submit({
      type: 'record',
      id: record.id,
      revision: record.revision,
      action: 'confirmRefund',
      refundId: refund.id,
      refundDate: date,
    });
  }

  return (
    <form className={styles.returnForm} onSubmit={save}>
      <FormGroup
        label={intl.get('sales_channels.return_date')}
        labelFor={id}
        inline
      >
        <InputGroup
          id={id}
          type="date"
          min={refund.date}
          max={today}
          value={date}
          required
          disabled={busy}
          onChange={changeDate}
        />
      </FormGroup>
      <Checkbox
        checked={confirmed}
        disabled={busy || !valid}
        onChange={checkReturn}
        label={intl.get('sales_channels.confirm_return', {
          amount: format(refund.amount),
          date: valid ? formatDate(date) : '—',
        })}
      />
      <div className={styles.group}>
        <Button
          type="submit"
          intent={Intent.PRIMARY}
          disabled={!confirmed || !valid}
          loading={busy}
        >
          {intl.get('sales_channels.save_return')}
        </Button>
        <Button type="button" minimal disabled={busy} onClick={cancel}>
          {intl.get('cancel')}
        </Button>
      </div>
    </form>
  );
}

/**
 * Distinguishes an open credit from a refund payment already recorded in the books.
 */
function refundStatus(refund: ChannelRefund, posted: boolean) {
  if (refund.refundPaymentId) return intl.get('sales_channels.return_recorded');
  if (refund.creditNoteId)
    return intl.get(
      refund.paid
        ? 'sales_channels.return_pending'
        : 'sales_channels.return_unverified',
    );
  if (posted) return intl.get('sales_channels.credit_pending');
  return intl.get(
    refund.paid ? 'sales_channels.refund_paid' : 'sales_channels.refund_unpaid',
  );
}

/**
 * Displays one entry per store refund and the native documents linked to it.
 */
export function OrderRefunds({
  record,
  active,
  canRefund,
  busy,
  submit,
  close,
  format,
  formatDate,
}: RefundProps) {
  const [confirming, setConfirming] = useState<string | null>(null);
  const { openDrawer } = useDrawerActions();
  const canView = useAbilityContext().can(
    CreditNoteAction.View,
    AbilitySubject.CreditNote,
  );
  const { refunds } = record;
  if (!refunds?.length) return null;

  const posted = record.status === 'posted';
  const pending = refunds.some(
    /**
     * Only retry missing documents that have enough payment evidence.
     */
    (refund) =>
      !refund.creditNoteId || (refund.paid && !refund.refundPaymentId),
  );
  const canRecord =
    active && canRefund && posted && !!record.invoiceId && !!record.paymentId;

  /**
   * Retries missing credits and verified payments without reposting the original sale.
   */
  function syncRefunds() {
    submit({
      type: 'record',
      id: record.id,
      revision: record.revision,
      action: 'syncRefunds',
    });
  }

  /**
   * Discards the manual payment date and its confirmation.
   */
  function cancel() {
    setConfirming(null);
  }

  /**
   * Keeps actions attached to their specific refund even when several share a date.
   */
  function renderRefund(refund: ChannelRefund) {
    /**
     * Opens the native credit for this refund.
     */
    function viewCredit() {
      close();
      openDrawer(DRAWERS.CREDIT_NOTE_DETAILS, {
        creditNoteId: refund.creditNoteId,
      });
    }

    /**
     * Opens the recorded return from the original payment account.
     */
    function viewReturn() {
      close();
      openDrawer(DRAWERS.REFUND_CREDIT_NOTE_DETAILS, {
        refundTransactionId: refund.refundPaymentId,
      });
    }

    /**
     * Requests the actual date of the previously returned payment.
     */
    function beginConfirmation() {
      setConfirming(refund.id);
    }

    const manual =
      canRecord &&
      !!refund.creditNoteId &&
      !refund.refundPaymentId &&
      !refund.paid;
    return (
      <div key={refund.id} className={styles.refund}>
        <div className={styles.refundSummary}>
          <div>
            <bdi>
              {intl.get('sales_channels.refund_number', { id: refund.id })}
            </bdi>
            <span className={Classes.TEXT_MUTED}>
              {' '}
              · {formatDate(refund.date)}
            </span>
          </div>
          <strong>{format(refund.amount)}</strong>
        </div>
        <div className={styles.refundSummary}>
          <span className={Classes.TEXT_MUTED}>
            {refundStatus(refund, posted)}
          </span>
          <div className={styles.group}>
            {canView && refund.creditNoteId && (
              <Button
                small
                minimal
                intent={Intent.PRIMARY}
                onClick={viewCredit}
                disabled={busy}
              >
                {intl.get('sales_channels.view_credit')}
              </Button>
            )}
            {canView && refund.refundPaymentId && (
              <Button
                small
                minimal
                intent={Intent.PRIMARY}
                onClick={viewReturn}
                disabled={busy}
              >
                {intl.get('sales_channels.view_return')}
              </Button>
            )}
            {manual && !confirming && (
              <Button small onClick={beginConfirmation} disabled={busy}>
                {intl.get('sales_channels.record_return')}
              </Button>
            )}
          </div>
        </div>
        {manual && confirming === refund.id && (
          <RecordReturn
            refund={refund}
            record={record}
            busy={busy}
            submit={submit}
            format={format}
            formatDate={formatDate}
            cancel={cancel}
          />
        )}
      </div>
    );
  }

  return (
    <section className={styles.refunds}>
      {refunds.map(renderRefund)}
      {canRecord && pending && !confirming && (
        <Button
          small
          icon={<ArrowsCwIcon />}
          onClick={syncRefunds}
          loading={busy}
        >
          {intl.get('sales_channels.retry_refunds')}
        </Button>
      )}
      {active &&
        !canRefund &&
        (record.status === 'ready' ||
          (posted &&
            refunds.some(
              /**
               * Completed refunds require no additional privileges.
               */
              (refund) => !refund.refundPaymentId,
            ))) && <p>{intl.get('sales_channels.refund_permission')}</p>}
    </section>
  );
}
