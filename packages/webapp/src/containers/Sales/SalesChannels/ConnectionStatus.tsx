import {
  Button,
  Classes,
  Dialog,
  DialogBody,
  DialogFooter,
  Intent,
  Tag,
} from '@blueprintjs/core';
import { CircleInfoIcon } from '@blueprintjs/icons/next';
import { parseISO } from 'date-fns';
import intl from 'react-intl-universal';
import styles from './SalesChannels.module.scss';
import type { SalesChannel } from '@/hooks/query/sales-channels/queries';
import { useDateInputFormatter } from '@/hooks/useDateInputFormatter';

/**
 * Opens the store's status details when an action is available.
 */
export function ConnectionStatusTag({
  status,
  onClick,
}: {
  status: SalesChannel['status'];
  onClick?: () => void;
}) {
  return (
    <Tag
      minimal
      intent={status === 'connected' ? Intent.SUCCESS : Intent.NONE}
      onClick={onClick}
      aria-haspopup={onClick ? 'dialog' : undefined}
      title={onClick && intl.get('sales_channels.connection_status')}
      endIcon={onClick && <CircleInfoIcon size={12} />}
    >
      {intl.get('sales_channels.' + status)}
    </Tag>
  );
}

/**
 * Shows the same local sync timestamp in the register, directory and status dialog.
 */
export function LastSyncTime({
  date,
  withLabel,
}: {
  date: string;
  withLabel?: boolean;
}) {
  const formatted = new Date(date).toLocaleString(
    intl.getInitOptions().currentLocale,
    { dateStyle: 'medium', timeStyle: 'short' },
  );
  return (
    <time dateTime={date}>
      {withLabel
        ? intl.get('sales_channels.last_sync', { date: formatted })
        : formatted}
    </time>
  );
}

/**
 * Reports a saved setting independently of whether the store is currently syncing.
 */
function FeatureStatus({
  label,
  enabled,
}: {
  label: string;
  enabled?: boolean;
}) {
  return (
    <div>
      <dt>{label}</dt>
      <dd>
        {enabled == null ? (
          '—'
        ) : (
          <Tag minimal intent={enabled ? Intent.SUCCESS : Intent.NONE}>
            {intl.get(
              enabled
                ? 'sales_channels.feature_enabled'
                : 'sales_channels.feature_disabled',
            )}
          </Tag>
        )}
      </dd>
    </div>
  );
}

/**
 * Shows the selected store's sync activity and saved connector settings.
 */
export function ConnectionStatusDialog({
  channel,
  close,
}: {
  channel: SalesChannel;
  close: () => void;
}) {
  const { formatDate } = useDateInputFormatter();
  const syncing = channel.configured && channel.status === 'connected';
  const schedule = syncing
    ? 'sales_channels.sync_schedule'
    : channel.status === 'paused'
      ? 'sales_channels.paused'
      : 'sales_channels.feature_disabled';

  return (
    <Dialog
      isOpen
      title={intl.get('sales_channels.connection_status')}
      onClose={close}
      className={styles.dialog}
    >
      <DialogBody>
        <div className={styles.group}>
          <h4>
            <bdi>{channel.name || 'WooCommerce'}</bdi>
          </h4>
          <ConnectionStatusTag status={channel.status} />
          {syncing && channel.ordersChanged && (
            <Tag minimal intent={Intent.PRIMARY}>
              {intl.get('sales_channels.orders_changed')}
            </Tag>
          )}
        </div>
        <bdi className={Classes.TEXT_MUTED} dir="ltr">
          {channel.storeUrl}
        </bdi>
        <dl className={styles.statusDetails}>
          <div>
            <dt>{intl.get('sales_channels.automatic_sync')}</dt>
            <dd>{intl.get(schedule)}</dd>
          </div>
          <div>
            <dt>{intl.get('sales_channels.last_sync_column')}</dt>
            <dd>
              {channel.lastSyncAt ? (
                <LastSyncTime date={channel.lastSyncAt} />
              ) : (
                intl.get('sales_channels.no_sync_yet')
              )}
            </dd>
          </div>
          <div>
            <dt>{intl.get('sales_channels.transaction_start_date')}</dt>
            <dd>
              {channel.transactionStartDate ? (
                <time dateTime={channel.transactionStartDate}>
                  {formatDate(parseISO(channel.transactionStartDate))}
                </time>
              ) : (
                intl.get('sales_channels.previous_24_hours')
              )}
            </dd>
          </div>
          <FeatureStatus
            label={intl.get('sales_channels.webhooks')}
            enabled={channel.webhooksEnabled}
          />
          <FeatureStatus
            label={intl.get('sales_channels.auto_post')}
            enabled={channel.autoPostEnabled}
          />
          <FeatureStatus
            label={intl.get('sales_channels.product_tracking')}
            enabled={channel.productTrackingEnabled}
          />
          <FeatureStatus
            label={intl.get('sales_channels.customer_tracking')}
            enabled={channel.customerTrackingEnabled}
          />
          <FeatureStatus
            label={intl.get('sales_channels.stock_sync_label')}
            enabled={channel.stockSyncEnabled}
          />
        </dl>
      </DialogBody>
      <DialogFooter
        actions={<Button onClick={close}>{intl.get('close')}</Button>}
      />
    </Dialog>
  );
}
