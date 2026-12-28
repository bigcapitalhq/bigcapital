import {
  Alert,
  Button,
  Callout,
  Classes,
  Dialog,
  DialogBody,
  DialogFooter,
  FormGroup,
  Intent,
  Switch,
} from '@blueprintjs/core';
import { Form, Formik, useField, useFormikContext } from 'formik';
import { useState } from 'react';
import intl from 'react-intl-universal';
import styles from './SalesChannels.module.scss';
import { useOrganizationToday } from './useOrganizationToday';
import type { ChannelDialogProps } from './SalesChannelsPage';
import { FInputGroup } from '@/components/Forms';
import {
  AbilitySubject,
  CustomerAction,
  ItemAction,
} from '@/constants/abilityOption';
import { useAbilityContext } from '@/hooks/utils/useAbilityContext';

interface FooterProps extends Pick<ChannelDialogProps, 'busy' | 'close'> {
  label: string;
  disabled?: boolean;
}

/**
 * Keeps cancellation and save buttons consistent across channel forms.
 */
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

interface PreferenceValues {
  transactionStartDate: string;
  autoPostEnabled: boolean;
  productTrackingEnabled: boolean;
  customerTrackingEnabled: boolean;
  stockSyncEnabled: boolean;
}

interface PreferenceSwitchProps {
  name: Exclude<keyof PreferenceValues, 'transactionStartDate'>;
  setting:
    | 'auto_post'
    | 'product_tracking'
    | 'customer_tracking'
    | 'stock_sync';
  busy: boolean;
  restricted?: boolean;
}

/**
 * Connects a preference with its description and any missing permission.
 */
function PreferenceSwitch({
  name,
  setting,
  busy,
  restricted,
}: PreferenceSwitchProps) {
  const [field] = useField<boolean>({ name, type: 'checkbox' });
  const key = `sales_channels.${setting}`;
  const hintId = `channel-${setting}-hint`;
  return (
    <>
      <Switch
        role="switch"
        size="large"
        name={name}
        label={intl.get(key)}
        aria-describedby={hintId}
        checked={field.checked}
        disabled={busy || restricted}
        onChange={field.onChange}
      />
      <p id={hintId} className={Classes.TEXT_MUTED}>
        {intl.get(`${key}_hint`)}
        {restricted && <>. {intl.get(`${key}_permission`)}</>}
      </p>
    </>
  );
}

/**
 * Sets the inclusive transaction start date, automatic posting, tracking and stock sync independently.
 */
export function PreferencesDialog({
  channel,
  submit,
  close,
  busy,
}: ChannelDialogProps) {
  const [initial] = useState(channel);
  const initialValues: PreferenceValues = {
    /** Keeps the selected calendar day unchanged across browser time zones. */
    transactionStartDate: initial.transactionStartDate ?? '',
    autoPostEnabled: initial.autoPostEnabled ?? false,
    /** Keeps product tracking local to the dialog until the user saves. */
    productTrackingEnabled: initial.productTrackingEnabled ?? false,
    /** Keeps customer tracking local to the dialog until the user saves. */
    customerTrackingEnabled: initial.customerTrackingEnabled ?? false,
    /** Keeps stock updates local to the dialog until the user saves. */
    stockSyncEnabled: initial.stockSyncEnabled ?? false,
  };

  /**
   * Saves all preferences against the connection version the user reviewed.
   */
  function save(values: PreferenceValues) {
    if (busy) return;
    submit({
      type: 'preferences',
      version: initial.version,
      ...values,
      transactionStartDate: values.transactionStartDate || undefined,
    });
  }

  return (
    <Dialog
      isOpen
      title={intl.get('sales_channels.preferences')}
      onClose={close}
      className={styles.dialog}
    >
      <Formik initialValues={initialValues} onSubmit={save}>
        <PreferenceFields channel={channel} busy={busy} close={close} />
      </Formik>
    </Dialog>
  );
}

/**
 * Keeps opt-outs available when the current user lacks permission to enable a setting.
 */
function PreferenceFields({
  channel,
  busy,
  close,
}: Omit<ChannelDialogProps, 'submit'>) {
  const { values, initialValues, dirty } = useFormikContext<PreferenceValues>();
  const { transactionStartDate, productTrackingEnabled, stockSyncEnabled } =
    values;
  const today = useOrganizationToday();
  const ability = useAbilityContext();
  const canCreateItems = ability.can(ItemAction.Create, AbilitySubject.Item);
  const canCreateCustomers = ability.can(
    CustomerAction.Create,
    AbilitySubject.Customer,
  );
  const validDate = transactionStartDate
    ? transactionStartDate >= earliestStartDate && transactionStartDate <= today
    : !initialValues.transactionStartDate;

  return (
    <Form>
      <DialogBody>
        <FormGroup
          label={intl.get('sales_channels.transaction_start_date')}
          labelFor="channel-transaction-start"
          helperText={
            <>
              {intl.get('sales_channels.transaction_start_hint')}
              {!transactionStartDate && !initialValues.transactionStartDate && (
                <> {intl.get('sales_channels.transaction_start_default')}</>
              )}
            </>
          }
        >
          <FInputGroup
            name="transactionStartDate"
            id="channel-transaction-start"
            type="date"
            min={earliestStartDate}
            max={today}
            required={!!initialValues.transactionStartDate}
            disabled={busy}
          />
        </FormGroup>
        <PreferenceSwitch
          name="autoPostEnabled"
          setting="auto_post"
          busy={busy}
          restricted={!initialValues.autoPostEnabled && !channel.canPost}
        />
        <PreferenceSwitch
          name="productTrackingEnabled"
          setting="product_tracking"
          busy={busy}
          restricted={!initialValues.productTrackingEnabled && !canCreateItems}
        />
        <PreferenceSwitch
          name="customerTrackingEnabled"
          setting="customer_tracking"
          busy={busy}
          restricted={
            !initialValues.customerTrackingEnabled && !canCreateCustomers
          }
        />
        <PreferenceSwitch
          name="stockSyncEnabled"
          setting="stock_sync"
          busy={busy}
        />
        {channel.status === 'paused' && (
          <p>{intl.get('sales_channels.preferences_paused')}</p>
        )}
        {stockSyncEnabled &&
          (!initialValues.stockSyncEnabled ||
            (productTrackingEnabled &&
              !initialValues.productTrackingEnabled)) && (
            <Callout intent={Intent.WARNING} role="alert">
              {intl.get('sales_channels.stock_sync_overwrite')}
              {productTrackingEnabled && (
                <> {intl.get('sales_channels.tracked_stock_sync_warning')}</>
              )}
            </Callout>
          )}
      </DialogBody>
      <ChannelFooter
        busy={busy}
        close={close}
        label={intl.get('save')}
        disabled={!dirty || !validDate}
      />
    </Form>
  );
}

/**
 * Explains what happens to keys and posted transactions before disconnecting.
 */
export function DisconnectDialog({
  channel,
  submit,
  close,
  busy,
}: ChannelDialogProps<'name' | 'version'>) {
  const [version] = useState(channel.version);
  /**
   * Removes local credentials for the reviewed connection version.
   */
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
