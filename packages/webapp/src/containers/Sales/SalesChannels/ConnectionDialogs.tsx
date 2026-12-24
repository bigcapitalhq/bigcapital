import {
  Alert,
  Button,
  Dialog,
  DialogBody,
  DialogFooter,
  FormGroup,
  InputGroup,
  Intent,
} from '@blueprintjs/core';
import { useState } from 'react';
import intl from 'react-intl-universal';
import styles from './SalesChannels.module.scss';
import type { ChannelDialogProps } from './SalesChannelsPage';
import type { FormEvent, ChangeEvent } from 'react';

interface FooterProps extends Pick<ChannelDialogProps, 'busy' | 'close'> {
  label: string;
  disabled?: boolean;
}

/** Keeps cancellation and save buttons consistent across channel forms. */
export function ChannelFooter({ busy, close, label, disabled }: FooterProps) {
  return (
    <DialogFooter
      actions={
        <>
          <Button type="button" onClick={close} disabled={busy}>
            {intl.get('cancel')}
          </Button>
          <Button
            type="submit"
            loading={busy}
            disabled={disabled}
            intent={Intent.PRIMARY}
            data-testId="channel-submit"
          >
            {label}
          </Button>
        </>
      }
    />
  );
}

/** Returns the calendar date in UTC, without local time offsets. */
function utcDay(timestamp: number) {
  return new Date(timestamp).toISOString().slice(0, 10);
}

/** Limits inclusive order modification dates to a 31-day UTC window. */
export function PreviewDialog({ submit, close, busy }: ChannelDialogProps) {
  const today = utcDay(Date.now());
  const [from, setFrom] = useState(today);
  const max = from ? utcDay(Date.parse(from) + 30 * 86400000) : today;
  /** Recomputes the allowable end date when a different range is selected. */
  function updateStart(event: ChangeEvent<HTMLInputElement>) {
    setFrom(event.currentTarget.value);
  }
  /** Syncs the selected period, including refunds on previously posted sales. */
  function preview(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    submit({
      type: 'preview',
      fromDate: from,
      toDate: String(form.get('toDate')),
    });
  }
  return (
    <Dialog
      isOpen
      title={intl.get('sales_channels.preview')}
      onClose={close}
      className={styles.dialog}
    >
      <form onSubmit={preview}>
        <DialogBody>
          <p>{intl.get('sales_channels.range_hint')}</p>
          <div className={styles.fields}>
            <FormGroup
              label={intl.get('sales_channels.from')}
              labelFor="channel-from"
            >
              <InputGroup
                id="channel-from"
                type="date"
                max={today}
                value={from}
                onChange={updateStart}
                required
              />
            </FormGroup>
            <FormGroup
              label={intl.get('sales_channels.to')}
              labelFor="channel-to"
            >
              <InputGroup
                id="channel-to"
                name="toDate"
                type="date"
                min={from}
                max={max < today ? max : today}
                defaultValue={today}
                required
              />
            </FormGroup>
          </div>
        </DialogBody>
        <ChannelFooter
          busy={busy}
          close={close}
          label={intl.get('sales_channels.preview')}
        />
      </form>
    </Dialog>
  );
}

/** Explains what happens to keys and posted transactions before disconnecting. */
export function DisconnectDialog({
  channel,
  submit,
  close,
  busy,
}: ChannelDialogProps) {
  const [version] = useState(channel.version);
  /** Removes local credentials for the reviewed connection version. */
  function disconnect() {
    submit({
      type: 'status',
      status: 'disconnected',
      version,
    });
  }
  return (
    <Alert
      isOpen
      onCancel={close}
      onConfirm={disconnect}
      loading={busy}
      intent={Intent.DANGER}
      cancelButtonText={intl.get('cancel')}
      confirmButtonText={intl.get('sales_channels.disconnect')}
    >
      {intl.get('sales_channels.disconnect_hint', { store: channel.name })}
    </Alert>
  );
}
