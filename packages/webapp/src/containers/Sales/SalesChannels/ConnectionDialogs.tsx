import {
  Alert,
  Button,
  Callout,
  Classes,
  Dialog,
  DialogBody,
  DialogFooter,
  FormGroup,
  InputGroup,
  Intent,
  Switch,
} from '@blueprintjs/core';
import { useState } from 'react';
import intl from 'react-intl-universal';
import styles from './SalesChannels.module.scss';
import { useOrganizationToday } from './useOrganizationToday';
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

const earliestStartDate = '1970-01-01';

/** Sets an inclusive transaction start date independently of the store's stock sync opt-in. */
export function PreferencesDialog({
  channel,
  submit,
  close,
  busy,
}: ChannelDialogProps) {
  const today = useOrganizationToday();
  const [initial] = useState(channel);
  const initialDate = initial.transactionStartDate ?? '';
  const initialStock = initial.stockSyncEnabled ?? false;
  const [transactionStartDate, setTransactionStartDate] = useState(initialDate);
  const [stockSyncEnabled, setStockSyncEnabled] = useState(initialStock);
  const changed =
    stockSyncEnabled !== initialStock || transactionStartDate !== initialDate;
  const validDate = transactionStartDate
    ? transactionStartDate >= earliestStartDate && transactionStartDate <= today
    : !initialDate;

  /** Keeps the selected calendar day unchanged across browser time zones. */
  function updateStart(event: ChangeEvent<HTMLInputElement>) {
    setTransactionStartDate(event.currentTarget.value);
  }

  /** Keeps stock updates local to the dialog until the user saves. */
  function toggleStockSync(event: ChangeEvent<HTMLInputElement>) {
    setStockSyncEnabled(event.currentTarget.checked);
  }

  /** Saves both preferences against the connection version the user reviewed. */
  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!changed || !validDate || busy) return;
    submit({
      type: 'preferences',
      version: initial.version,
      stockSyncEnabled,
      transactionStartDate: transactionStartDate || undefined,
    });
  }

  return (
    <Dialog
      isOpen
      title={intl.get('sales_channels.preferences')}
      onClose={close}
      className={styles.dialog}
    >
      <form onSubmit={save}>
        <DialogBody>
          <FormGroup
            label={intl.get('sales_channels.transaction_start_date')}
            labelFor="channel-transaction-start"
            helperText={
              <>
                {intl.get('sales_channels.transaction_start_hint')}
                {!transactionStartDate && !initialDate && (
                  <> {intl.get('sales_channels.transaction_start_default')}</>
                )}
              </>
            }
          >
            <InputGroup
              id="channel-transaction-start"
              type="date"
              min={earliestStartDate}
              max={today}
              value={transactionStartDate}
              onChange={updateStart}
              required={!!initialDate}
              disabled={busy}
            />
          </FormGroup>
          <Switch
            role="switch"
            size="large"
            label={intl.get('sales_channels.stock_sync')}
            aria-describedby="channel-stock-sync-hint"
            checked={stockSyncEnabled}
            disabled={busy}
            onChange={toggleStockSync}
          />
          <p id="channel-stock-sync-hint" className={Classes.TEXT_MUTED}>
            {intl.get('sales_channels.stock_sync_hint')}
          </p>
          {channel.status === 'paused' && (
            <p>{intl.get('sales_channels.preferences_paused')}</p>
          )}
          {!initialStock && stockSyncEnabled && (
            <Callout intent={Intent.WARNING} role="alert">
              {intl.get('sales_channels.stock_sync_overwrite')}
            </Callout>
          )}
        </DialogBody>
        <ChannelFooter
          busy={busy}
          close={close}
          label={intl.get('save')}
          disabled={!changed || !validDate}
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
}: ChannelDialogProps<'name' | 'version'>) {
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
