import {
  BP_Table,
  withPagination,
} from '@bigcapitalhq/blueprintjs-react-table';
import '@bigcapitalhq/blueprintjs-react-table/styles.css';
import {
  Alert,
  Button,
  Callout,
  Checkbox,
  Classes,
  Dialog,
  DialogBody,
  DialogFooter,
  Intent,
  Menu,
  MenuItem,
  Popover,
  Tag,
} from '@blueprintjs/core';
import {
  ArrowArcLeftIcon,
  DotsThreeIcon,
  FileLinesIcon,
} from '@blueprintjs/icons/next';
import { createColumnHelper } from '@tanstack/react-table';
import { isValid, parseISO } from 'date-fns';
import { useCallback, useMemo, useState } from 'react';
import intl from 'react-intl-universal';
import { OrderRefunds } from './OrderRefunds';
import { paymentMethodLabel } from './paymentMethods';
import styles from './SalesChannels.module.scss';
import type { ChannelDialogProps } from './SalesChannelsPage';
import type { ChannelRecord } from '@/hooks/query/sales-channels/queries';
import type {
  BP_PaginatedTableProps,
  BP_TableFeatures,
} from '@bigcapitalhq/blueprintjs-react-table';
import type { ChangeEvent } from 'react';
import { AppToaster, DashboardContentTable, EmptyStatus } from '@/components';
import {
  getDashboardTableProps,
  getRowId,
  onCellDetailClick,
  useTableRowSelection,
} from '@/components/Datatable/blueprintTable';
import {
  AbilitySubject,
  PaymentReceiveAction,
  SaleInvoiceAction,
} from '@/constants/abilityOption';
import { currencies } from '@/constants/currencies';
import { DRAWERS } from '@/constants/drawers';
import { TABLES } from '@/constants/tables';
import { useDateInputFormatter, useMemorizedColumnsWidths } from '@/hooks';
import { useAccounts } from '@/hooks/query/accounts';
import { useCustomer } from '@/hooks/query/customers';
import { useDrawerActions } from '@/hooks/state/dashboard';
import { useAbilityContext } from '@/hooks/utils/useAbilityContext';

const OrderTable = withPagination<ChannelRecord>(BP_Table);
const column = createColumnHelper<BP_TableFeatures, ChannelRecord>();
const maxSelection = 100;
const pageSizes = [25, 50, maxSelection];

// Match the catalog precision requested from WooCommerce, including amounts held for review.
const sourceDigits = Math.max(
  ...Object.values(currencies).map(
    /**
     * Account for every currency that may appear in the order register.
     */
    (currency) => currency.decimal_digits,
  ),
);

/**
 * Uses the catalog precision while keeping extra source digits visible for review.
 */
function money(amount: number, currency: string) {
  const locale = intl.getInitOptions().currentLocale;
  // Display each source amount directly to avoid floating-point errors from adding decimals.
  if (!/^[A-Z]{3}$/.test(currency))
    return (
      new Intl.NumberFormat(locale, {
        maximumFractionDigits: sourceDigits,
      }).format(amount) +
      ' ' +
      currency
    );
  return new Intl.NumberFormat(locale, {
    style: 'currency',
    currency,
    currencyDisplay: 'code',
    minimumFractionDigits: currencies[currency]?.decimal_digits,
    maximumFractionDigits: sourceDigits,
  }).format(amount);
}

/**
 * Formats the order's accounting day using the current organization's date preference.
 */
function useOrderDateFormatter() {
  const { formatDate } = useDateInputFormatter();
  return useCallback(
    /**
     * Parse the date as a calendar day so a browser offset cannot move the sale to another day.
     */
    (value: string) => {
      const date = parseISO(value);
      return isValid(date) ? formatDate(date) : '—';
    },
    [formatDate],
  );
}

/**
 * Includes posted orders with later changes in the review filter.
 */
function needsReview(order: ChannelRecord) {
  return (
    order.status === 'review' ||
    (order.status === 'posted' &&
      (order.issues.length > 0 ||
        !!order.refunds?.some(
          /**
           * Show unconfirmed returns and failed imports in Needs review.
           */
          (refund) => !refund.refundPaymentId,
        )))
  );
}

/**
 * Uses the displayed status for sorting and distinguishes subsequent changes.
 */
function orderStatusLabel(order: ChannelRecord) {
  return intl.get(
    order.status === 'posted' && needsReview(order)
      ? 'sales_channels.posted_review'
      : 'sales_channels.' + order.status,
  );
}

/**
 * Displays both the original posting and any subsequent exception.
 */
function OrderStatus({ order }: { order: ChannelRecord }) {
  const intent = needsReview(order)
    ? Intent.WARNING
    : order.status === 'posted'
      ? Intent.SUCCESS
      : order.status === 'ready'
        ? Intent.PRIMARY
        : Intent.NONE;
  return (
    <Tag minimal intent={intent}>
      {orderStatusLabel(order)}
    </Tag>
  );
}

export interface OrderFilters {
  search: string;
  status: string;
}

interface RegisterProps {
  records: ChannelRecord[];
  active: boolean;
  busy: boolean;
  selected: ChannelRecord[];
  onSelect: (orders: ChannelRecord[]) => void;
  filters: OrderFilters;
  compact: boolean;
  open: (record: ChannelRecord) => void;
  undo: (record: ChannelRecord) => void;
}

/**
 * Protect an order as soon as either accounting document is linked.
 */
function isPosted(order: ChannelRecord) {
  return order.status === 'posted' || !!order.invoiceId || !!order.paymentId;
}

/**
 * Hide Undo when the server withheld access, including for unposted orders.
 */
function showUndo(order: ChannelRecord) {
  return (
    order.status === 'posted' && (order.canUndo || !!order.undoBlockedReason)
  );
}

/**
 * Filters synced orders by status and search text across all pages.
 */
function filterOrders(
  records: ChannelRecord[],
  { search, status }: OrderFilters,
) {
  const term = search.trim().toLowerCase();
  const rows: ChannelRecord[] = [];

  for (const order of records) {
    if (
      status !== 'all' &&
      order.status !== status &&
      !(status === 'review' && needsReview(order))
    )
      continue;
    if (
      term &&
      ![
        order.number,
        order.method,
        paymentMethodLabel(order.method),
        order.transactionId,
        order.sourceStatus,
        ...order.issues,
      ]
        .join(' ')
        .toLowerCase()
        .includes(term)
    )
      continue;
    rows.push(order);
  }

  return rows;
}

/**
 * Shows the original order total before deducting any refunds.
 */
function orderColumns(
  open: RegisterProps['open'],
  undo: RegisterProps['undo'],
  enabled: boolean,
  formatOrderDate: (date: string) => string,
) {
  return column.columns([
    column.accessor('number', {
      header: intl.get('sales_channels.order'),
      size: 110,
      /**
       * Keeps the order number isolated in right-to-left layouts.
       */
      cell: ({ getValue }) => <bdi>#{getValue()}</bdi>,
    }),
    column.accessor('date', {
      header: intl.get('date'),
      size: 155,
      meta: { bodyCellInnerClassName: Classes.TEXT_MUTED },
      /**
       * Displays the organization's date format while sorting by the source date.
       */
      cell: ({ getValue }) => formatOrderDate(getValue()),
    }),
    column.accessor(
      /**
       * Sorts and copies the displayed payment method.
       */
      (order) => paymentMethodLabel(order.method),
      {
        id: 'method',
        header: intl.get('sales_channels.method'),
        size: 160,
        meta: { bodyCellInnerClassName: Classes.TEXT_MUTED },
        /**
         * Isolates gateway identifiers in translated layouts.
         */
        cell: ({ getValue }) => <bdi>{getValue()}</bdi>,
      },
    ),
    // Show the store's order total even when the order has not been posted.
    column.accessor('total', {
      header: intl.get('sales_channels.total'),
      size: 155,
      meta: { textAlign: 'end', tabularNums: true },
      /**
       * Formats the sale in the original currency.
       */
      cell: ({ row, getValue }) => money(getValue(), row.original.currency),
    }),
    column.accessor('refundTotal', {
      header: intl.get('sales_channels.refunds'),
      size: 145,
      meta: { textAlign: 'end', tabularNums: true },
      /**
       * Distinguishes unrefunded sales from refund amounts.
       */
      cell: ({ row, getValue }) =>
        getValue() ? money(getValue(), row.original.currency) : '—',
    }),
    column.accessor(orderStatusLabel, {
      id: 'status',
      header: intl.get('sales_channels.status'),
      size: 195,
      /**
       * Highlights posted orders that need further review.
       */
      cell: ({ row }) => <OrderStatus order={row.original} />,
    }),
    column.display({
      id: 'actions',
      size: 52,
      enableResizing: false,
      meta: { textAlign: 'center' },
      /**
       * Provides a keyboard-accessible way to review the selected order.
       */
      cell: ({ row }) => {
        /**
         * Pins the selected order revision for review.
         */
        function review() {
          open(row.original);
        }
        /**
         * Bind the warning to the posting visible when the menu was opened.
         */
        function confirmUndo() {
          undo(row.original);
        }
        return (
          <Popover
            minimal
            placement="bottom-end"
            content={
              <Menu>
                <MenuItem
                  icon={<FileLinesIcon aria-hidden />}
                  text={intl.get('sales_channels.details')}
                  onClick={review}
                />
                {showUndo(row.original) && (
                  <MenuItem
                    icon={<ArrowArcLeftIcon aria-hidden />}
                    text={intl.get('sales_channels.undo')}
                    intent={Intent.DANGER}
                    disabled={!enabled || !row.original.canUndo}
                    title={row.original.undoBlockedReason}
                    onClick={confirmUndo}
                  />
                )}
              </Menu>
            }
          >
            <Button
              small
              minimal
              icon={<DotsThreeIcon aria-hidden />}
              aria-label={intl.get('sales_channels.order_actions', {
                number: row.original.number,
              })}
              aria-haspopup="menu"
            />
          </Popover>
        );
      },
    }),
  ]);
}

/**
 * Labels the controls that return to the preceding page or show the next page of orders.
 */
const pageButtonProps: BP_PaginatedTableProps<ChannelRecord>['paginationButtonProps'] =
  (action) => ({
    small: true,
    'aria-label': intl.get('sales_channels.' + action),
  });

/**
 * Sorts and pages the orders matching the current filters.
 */
export function OrderRegister({
  records,
  active,
  busy,
  selected,
  onSelect,
  filters,
  compact,
  open,
  undo,
}: RegisterProps) {
  const [columnSizing, setColumnSizing] = useMemorizedColumnsWidths(
    TABLES.SALES_CHANNELS,
  );
  const formatOrderDate = useOrderDateFormatter();
  const columns = useMemo(
    /**
     * Keeps column definitions stable when a dialog opens or the filters change.
     */
    () => orderColumns(open, undo, active && !busy, formatOrderDate),
    [open, undo, active, busy, formatOrderDate],
  );
  const rows = useMemo(
    /**
     * Preserves the current page when unrelated store controls change.
     */
    () => filterOrders(records, filters),
    [records, filters],
  );

  /**
   * Retain the original order revisions while selecting across pages.
   */
  function selectOrders(ids: number[]) {
    if (busy || !active) return;
    if (ids.length > maxSelection) {
      AppToaster.show({
        intent: Intent.WARNING,
        message: intl.get('sales_channels.selection_limit', {
          count: maxSelection,
        }),
      });
      return;
    }
    const checked = new Set(ids);
    onSelect(
      rows.filter(
        /**
         * Ignore any posted order even if a range selection includes its row.
         */
        (order) => checked.has(order.id) && !isPosted(order),
      ),
    );
  }

  const selection = useTableRowSelection(
    selected.map(
      /**
       * Match the stable order IDs used by the table.
       */
      (order) => order.id,
    ),
    selectOrders,
  );

  /**
   * Apply the same exclusion rules as the single-order dialog.
   */
  const canSelect: BP_PaginatedTableProps<ChannelRecord>['enableRowSelection'] =
    (row) => active && !busy && !isPosted(row.original);

  /**
   * Opens the order from any data cell while preserving modified clicks for selection.
   */
  const getCellProps: BP_PaginatedTableProps<ChannelRecord>['getCellProps'] = ({
    row,
    column,
  }) => {
    if (column.id === 'actions') return;
    return {
      className: styles.orderCell,
      'data-testId':
        column.id === 'number' ? 'channel-order-' + row.original.id : undefined,
      onClick: onCellDetailClick(
        /**
         * Reviews the revision displayed in this row.
         */
        () => open(row.original),
      ),
    };
  };

  return (
    <DashboardContentTable>
      <OrderTable
        columns={columns}
        data={rows}
        getRowId={getRowId}
        getCellProps={getCellProps}
        {...getDashboardTableProps(compact)}
        {...selection}
        enableRowSelection={canSelect}
        showRowSelectionCheckboxes={active}
        enableRowHeader={false}
        enableSorting
        enableGhostCells
        state={{ columnSizing }}
        onColumnSizingChange={setColumnSizing}
        initialPageSize={pageSizes[0]}
        pageSizeOptions={pageSizes}
        paginationWithEdges={false}
        paginationButtonProps={pageButtonProps}
        pageSizeButtonProps={{ small: true }}
        showPaginationBar={rows.length > 0}
      />
      {!rows.length && (
        <EmptyStatus title={intl.get('sales_channels.no_matches')} />
      )}
    </DashboardContentTable>
  );
}

/**
 * Confirm deletion of the sale and the linked credit notes and refund payments together.
 */
export function UndoPostingAlert({
  record,
  channel,
  busy,
  close,
  submit,
}: ChannelDialogProps<'name'> & { record: ChannelRecord }) {
  let credits = 0;
  let payments = 0;
  for (const refund of record.refunds ?? []) {
    if (refund.creditNoteId) credits++;
    if (refund.refundPaymentId) payments++;
  }

  /**
   * Send only the reviewed order revision, leaving document selection to the server.
   */
  function confirm() {
    if (busy || !record.canUndo) return;
    submit({
      type: 'record',
      action: 'undo',
      id: record.id,
      revision: record.revision,
    });
  }

  return (
    <Alert
      isOpen
      canEscapeKeyCancel={!busy}
      intent={Intent.DANGER}
      icon={<ArrowArcLeftIcon />}
      className={styles.dialog}
      confirmButtonText={intl.get('sales_channels.undo')}
      cancelButtonText={intl.get('cancel')}
      onConfirm={confirm}
      onCancel={close}
      loading={busy}
    >
      <p>
        <strong>
          {intl.get('sales_channels.undo_title', {
            number: record.number,
            store: channel.name,
          })}
        </strong>
      </p>
      <p>
        {intl.get('sales_channels.undo_sale', {
          amount: money(record.total, record.currency),
        })}{' '}
        {credits > 0 &&
          intl.get('sales_channels.undo_refunds', { credits, payments })}
      </p>
      <p>{intl.get('sales_channels.undo_store')}</p>
      <p>{intl.get('sales_channels.undo_excluded')}</p>
    </Alert>
  );
}

interface OrderProps extends ChannelDialogProps {
  record: ChannelRecord;
  mappings: () => void;
  undo: RegisterProps['undo'];
}

/**
 * Reviews immutable source amounts and requires explicit approval of each eligible sale.
 */
export function OrderDialog({
  record,
  channel,
  close,
  busy,
  submit,
  mappings,
  undo,
}: OrderProps) {
  const [confirmed, setConfirmed] = useState(false);
  const formatOrderDate = useOrderDateFormatter();
  const formattedDate = formatOrderDate(record.date);
  const cashOnDelivery = record.method === 'cod';
  const { openDrawer } = useDrawerActions();
  const ability = useAbilityContext();
  const active = channel.configured && channel.status === 'connected';
  const posted = isPosted(record);
  const ready =
    active &&
    !posted &&
    record.status === 'ready' &&
    !record.issues.length &&
    (!record.refunds?.length || channel.canRefund) &&
    channel.canPost;
  const mapping = channel.mappings;
  const accounts = useAccounts(undefined, { enabled: ready });
  const customer = useCustomer(
    ready ? (record.customerId ?? mapping?.customerId) : undefined,
  );
  const labels = new Map<number, string>();
  for (const account of accounts.data ?? [])
    labels.set(account.id, account.name);
  const gateway = mapping?.gateways.find(
    /**
     * Finds the clearing destination bound to this payment method.
     */
    (row) => row.method === record.method,
  );
  const clearing = gateway && labels.get(gateway.clearingAccountId);
  const incomeIds = {
    product: mapping?.salesAccountId,
    shipping: mapping?.shippingAccountId,
    fee: mapping?.feeAccountId,
  };
  const orderUrl =
    channel.storeUrl +
    '/wp-admin/admin.php?page=wc-orders&action=edit&id=' +
    encodeURIComponent(record.orderId);

  /**
   * Opens the linked invoice in the native drawer.
   */
  function viewInvoice() {
    close();
    openDrawer(DRAWERS.INVOICE_DETAILS, { invoiceId: record.invoiceId });
  }
  /**
   * Opens the linked collection in the native drawer.
   */
  function viewPayment() {
    close();
    openDrawer(DRAWERS.PAYMENT_RECEIVED_DETAILS, {
      paymentReceiveId: record.paymentId,
    });
  }
  /**
   * Requires a fresh confirmation on every dialog open.
   */
  function checkPayment(event: ChangeEvent<HTMLInputElement>) {
    setConfirmed(event.currentTarget.checked);
  }
  /**
   * Posts only the reviewed order revision.
   */
  function post() {
    if (ready && confirmed)
      submit({
        type: 'record',
        id: record.id,
        revision: record.revision,
        action: 'post',
      });
  }
  /**
   * Excludes an unposted order or sends a previously excluded one back for review.
   */
  function toggleExclude() {
    submit({
      type: 'record',
      id: record.id,
      revision: record.revision,
      action: record.status === 'excluded' ? 'restore' : 'exclude',
    });
  }
  /**
   * Keep the details open behind the warning in case the user cancels.
   */
  function confirmUndo() {
    undo(record);
  }
  /**
   * Formats a line or order total in the source currency.
   */
  function format(value: number) {
    return money(value, record.currency);
  }
  /**
   * Subtracts at currency precision to avoid binary rounding noise in the displayed remainder.
   */
  function afterRefunds() {
    const precision =
      currencies[record.currency]?.decimal_digits ?? sourceDigits;
    return format(
      Number((record.total - record.refundTotal).toFixed(precision)),
    );
  }
  /**
   * Shows product quantities and separates pre-tax income from sales tax.
   */
  function orderLine(line: ChannelRecord['lines'][number], index: number) {
    const account = incomeIds[line.kind as keyof typeof incomeIds];
    return (
      <tr key={index}>
        <td>
          {line.description}
          <div className={Classes.TEXT_MUTED}>
            {intl.get('sales_channels.' + line.kind)}
            {ready && account ? ' · ' + (labels.get(account) ?? '—') : ''}
          </div>
        </td>
        <td className={styles.amount}>{line.quantity}</td>
        <td className={styles.amount}>{format(line.amount)}</td>
        <td className={styles.amount}>
          {format(line.tax)}
          {line.rateId && (
            <div className={Classes.TEXT_MUTED}>
              {intl.get('sales_channels.rate', { id: line.rateId })}
            </div>
          )}
        </td>
      </tr>
    );
  }

  return (
    <Dialog
      isOpen
      onClose={close}
      title={intl.get('sales_channels.order') + ' #' + record.number}
      className={styles.wideDialog}
    >
      <DialogBody>
        <div className={styles.group}>
          <OrderStatus order={record} />
          <span>
            {formattedDate} · {record.sourceStatus}
          </span>
          {channel.storeUrl && (
            <a href={orderUrl} target="_blank" rel="noopener noreferrer">
              {intl.get('sales_channels.view_store')}
            </a>
          )}
        </div>
        <p>
          <bdi>{paymentMethodLabel(record.method)}</bdi> ·{' '}
          <bdi>
            {record.transactionId ||
              intl.get(
                cashOnDelivery
                  ? 'sales_channels.cod_reference'
                  : 'sales_channels.no_reference',
              )}
          </bdi>
        </p>
        {record.issues.length > 0 && (
          <Callout intent={Intent.WARNING}>
            {record.issues.join(' ')}
            {active && !posted && (
              <Button small minimal onClick={mappings} disabled={busy}>
                {intl.get('sales_channels.mappings')}
              </Button>
            )}
          </Callout>
        )}
        <div className={styles.tableScroll}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th>{intl.get('description')}</th>
                <th className={styles.amount}>{intl.get('quantity')}</th>
                <th className={styles.amount}>
                  {intl.get('sales_channels.net')}
                </th>
                <th className={styles.amount}>
                  {intl.get('sales_channels.tax')}
                </th>
              </tr>
            </thead>
            <tbody>{record.lines.map(orderLine)}</tbody>
          </table>
        </div>
        <div className={styles.summary}>
          <span>
            {intl.get('sales_channels.total')}{' '}
            <strong>{format(record.total)}</strong>
          </span>
          <span>
            {intl.get('sales_channels.tax')}{' '}
            <strong>{format(record.tax)}</strong>
          </span>
          <span>
            {intl.get('sales_channels.refunds')}{' '}
            <strong>{format(record.refundTotal)}</strong>
          </span>
          {record.refundTotal > 0 && (
            <span>
              {intl.get('sales_channels.after_refunds')}{' '}
              <strong>{afterRefunds()}</strong>
            </span>
          )}
        </div>
        <OrderRefunds
          record={record}
          active={active}
          canRefund={!!channel.canRefund}
          format={format}
          formatDate={formatOrderDate}
          busy={busy}
          close={close}
          submit={submit}
        />
        {ready && (
          <>
            <p>
              {intl.get('sales_channels.destination', {
                customer: customer.data?.displayName ?? '—',
                account: clearing ?? '—',
              })}
            </p>
            {channel.productTrackingEnabled && (
              <p>{intl.get('sales_channels.tracked_stock')}</p>
            )}
            <p className={Classes.TEXT_MUTED}>
              {intl.get(
                record.refunds?.length
                  ? 'sales_channels.refund_hint'
                  : 'sales_channels.future_refunds',
              )}
            </p>
            <Checkbox
              checked={confirmed}
              onChange={checkPayment}
              disabled={busy || !clearing || !customer.data}
              label={intl.get(
                cashOnDelivery
                  ? 'sales_channels.confirm_cod'
                  : 'sales_channels.confirm_post',
                {
                  amount: format(record.total),
                  date: formattedDate,
                },
              )}
            />
          </>
        )}
        {record.status === 'ready' && !channel.canPost && (
          <p>{intl.get('sales_channels.permission')}</p>
        )}
        {record.undoBlockedReason &&
          !record.issues.includes(record.undoBlockedReason) && (
            <Callout intent={Intent.WARNING}>
              {record.undoBlockedReason}
            </Callout>
          )}
        {active && record.status === 'excluded' && channel.autoPostEnabled && (
          <Callout intent={Intent.WARNING}>
            {intl.get('sales_channels.restore_auto_post')}
          </Callout>
        )}
      </DialogBody>
      <DialogFooter
        actions={
          <>
            {record.invoiceId &&
              ability.can(SaleInvoiceAction.View, AbilitySubject.Invoice) && (
                <Button onClick={viewInvoice}>
                  {intl.get('sales_channels.invoice')}
                </Button>
              )}
            {record.paymentId &&
              ability.can(
                PaymentReceiveAction.View,
                AbilitySubject.PaymentReceive,
              ) && (
                <Button onClick={viewPayment}>
                  {intl.get('sales_channels.payment')}
                </Button>
              )}
            {showUndo(record) && (
              <Button
                minimal
                icon={<ArrowArcLeftIcon />}
                intent={Intent.DANGER}
                disabled={busy || !active || !record.canUndo}
                onClick={confirmUndo}
              >
                {intl.get('sales_channels.undo')}
              </Button>
            )}
            {!posted && active && (
              <Button minimal disabled={busy} onClick={toggleExclude}>
                {intl.get(
                  record.status === 'excluded'
                    ? 'sales_channels.restore'
                    : 'sales_channels.exclude',
                )}
              </Button>
            )}
            <Button onClick={close} disabled={busy}>
              {intl.get('close')}
            </Button>
            {ready && (
              <Button
                intent={Intent.PRIMARY}
                disabled={!confirmed || !clearing || !customer.data}
                loading={busy}
                onClick={post}
                data-testId="channel-post"
              >
                {intl.get(
                  record.refunds?.length
                    ? 'sales_channels.post_refunds'
                    : 'sales_channels.post',
                )}
              </Button>
            )}
          </>
        }
      />
    </Dialog>
  );
}
