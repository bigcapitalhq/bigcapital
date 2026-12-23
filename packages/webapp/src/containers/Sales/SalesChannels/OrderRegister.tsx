import {
  Button,
  Callout,
  Checkbox,
  Classes,
  Dialog,
  DialogBody,
  DialogFooter,
  HTMLSelect,
  InputGroup,
  Intent,
  Tag,
} from '@blueprintjs/core';
import { useState } from 'react';
import intl from 'react-intl-universal';
import { paymentMethodLabel } from './paymentMethods';
import styles from './SalesChannels.module.scss';
import type { ChannelDialogProps } from './SalesChannelsPage';
import type {
  ChannelRecord,
  SalesChannel,
} from '@/hooks/query/sales-channels/queries';
import type { ChangeEvent } from 'react';
import {
  AbilitySubject,
  PaymentReceiveAction,
  SaleInvoiceAction,
} from '@/constants/abilityOption';
import { currencies } from '@/constants/currencies';
import { DRAWERS } from '@/constants/drawers';
import { stripePaymentUrl } from '@/ee/sales-channels/stripe/connection';
import { useAccounts } from '@/hooks/query/accounts';
import { useCustomer } from '@/hooks/query/customers';
import { useDrawerActions } from '@/hooks/state/dashboard';
import { useAbilityContext } from '@/hooks/utils/useAbilityContext';

const statuses = ['all', 'ready', 'review', 'waiting', 'posted', 'excluded'];
const pageSize = 25;

// Match the catalog precision requested from stores, including amounts held for review.
const sourceDigits = Math.max(
  ...Object.values(currencies).map(
    /** Account for every currency that may appear in a single preview. */
    (currency) => currency.decimal_digits,
  ),
);
const sourceDecimal = new Intl.NumberFormat('en-US', {
  useGrouping: false,
  minimumFractionDigits: sourceDigits,
  maximumFractionDigits: sourceDigits,
});

interface CurrencyTotals {
  sales: bigint;
  refunds: bigint;
  tax: bigint;
}

/** Accumulates source decimals without introducing floating-point tails into the summary. */
function sourceUnits(amount: number) {
  return BigInt(sourceDecimal.format(amount).replace('.', ''));
}

/** Uses the catalog precision while keeping extra source digits visible for review. */
function money(amount: number | bigint, currency: string) {
  const locale = intl.getInitOptions().currentLocale;
  const value =
    typeof amount === 'bigint'
      ? (`${amount}e-${sourceDigits}` as `${number}`)
      : amount;
  if (!/^[A-Z]{3}$/.test(currency))
    return (
      new Intl.NumberFormat(locale, {
        maximumFractionDigits: sourceDigits,
      }).format(value) +
      ' ' +
      currency
    );
  return new Intl.NumberFormat(locale, {
    style: 'currency',
    currency,
    currencyDisplay: 'code',
    minimumFractionDigits: currencies[currency]?.decimal_digits,
    maximumFractionDigits: sourceDigits,
  }).format(value);
}

/** Formats accounting dates in UTC so a browser offset cannot move a sale across dates. */
function orderDate(date: string) {
  const stamp = Date.parse(date);
  return Number.isNaN(stamp)
    ? '—'
    : new Date(stamp).toLocaleDateString(intl.getInitOptions().currentLocale, {
        timeZone: 'UTC',
      });
}

/** Includes posted orders with later changes in the review filter. */
function needsReview(order: ChannelRecord) {
  return (
    order.status === 'review' ||
    (order.status === 'posted' && order.issues.length > 0)
  );
}

/** Displays both the original posting and any subsequent exception. */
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
      {intl.get(
        order.status === 'posted' && needsReview(order)
          ? 'sales_channels.posted_review'
          : 'sales_channels.' + order.status,
      )}
    </Tag>
  );
}

interface RegisterProps {
  channel: SalesChannel;
  open: (record: ChannelRecord) => void;
}

/** Preserves Shopify names and shortens long Stripe session IDs in the register. */
function orderName(channel: SalesChannel, order: ChannelRecord) {
  if (channel.provider === 'stripe' && order.number.length > 24)
    return order.number.slice(0, 8) + '…' + order.number.slice(-12);
  return channel.provider === 'woocommerce' ? '#' + order.number : order.number;
}

/** Builds an admin link only from a recognized source order identifier. */
function orderAdminUrl(channel: SalesChannel, record: ChannelRecord) {
  if (!channel.storeUrl) return;
  if (channel.provider === 'stripe')
    return stripePaymentUrl(channel.storeUrl, record.transactionId);
  if (channel.provider === 'shopify') {
    const id = /^(?:gid:\/\/shopify\/Order\/)?(\d+)$/.exec(record.orderId)?.[1];
    if (
      !id ||
      !/^https:\/\/[a-z0-9-]+\.myshopify\.com\/?$/i.test(channel.storeUrl)
    )
      return;
    return new URL('/admin/orders/' + id, channel.storeUrl).href;
  }
  return (
    channel.storeUrl +
    '/wp-admin/admin.php?page=wc-orders&action=edit&id=' +
    encodeURIComponent(record.orderId)
  );
}

/** Filters the latest preview and keeps sales and refund totals separate by currency. */
export function OrderRegister({ channel, open }: RegisterProps) {
  const { records } = channel;
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('all');
  const [page, setPage] = useState(0);
  const term = search.trim().toLowerCase();
  const rows: ChannelRecord[] = [];
  const totals = new Map<string, CurrencyTotals>();
  let reviewCount = 0;

  for (const order of records) {
    if (needsReview(order)) reviewCount++;
    if (
      filter !== 'all' &&
      order.status !== filter &&
      !(filter === 'review' && needsReview(order))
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
    const total = totals.get(order.currency) ?? {
      sales: BigInt(0),
      refunds: BigInt(0),
      tax: BigInt(0),
    };
    total.sales += sourceUnits(order.total);
    total.refunds += sourceUnits(order.refundTotal);
    total.tax += sourceUnits(order.tax);
    totals.set(order.currency, total);
  }

  const lastPage = Math.max(Math.ceil(rows.length / pageSize) - 1, 0);
  const currentPage = Math.min(lastPage, page);
  const start = currentPage * pageSize;

  /** Resets pagination when the search changes. */
  function searchOrders(event: ChangeEvent<HTMLInputElement>) {
    setSearch(event.currentTarget.value);
    setPage(0);
  }
  /** Applies a status filter to all records in the preview. */
  function filterOrders(event: ChangeEvent<HTMLSelectElement>) {
    setFilter(event.currentTarget.value);
    setPage(0);
  }
  /** Returns to the preceding page of orders. */
  function previous() {
    setPage(currentPage - 1);
  }
  /** Shows the next page of orders. */
  function next() {
    setPage(currentPage + 1);
  }
  /** Builds a localized filter option. */
  function statusOption(value: string) {
    return { value, label: intl.get('sales_channels.' + value) };
  }
  /** Shows the original order total before deducting any refunds. */
  function renderRow(order: ChannelRecord) {
    /** Pins the selected order revision for review. */
    function review() {
      open(order);
    }
    return (
      <tr key={order.id}>
        <td>
          <Button
            minimal
            intent={Intent.PRIMARY}
            onClick={review}
            data-testId={'channel-order-' + order.id}
          >
            <bdi>{orderName(channel, order)}</bdi>
          </Button>
        </td>
        <td>{orderDate(order.date)}</td>
        <td>
          <bdi>{paymentMethodLabel(order.method)}</bdi>
        </td>
        <td className={styles.amount}>{money(order.total, order.currency)}</td>
        <td className={styles.amount}>
          {order.refundTotal ? money(order.refundTotal, order.currency) : '—'}
        </td>
        <td>
          <OrderStatus order={order} />
        </td>
        <td>
          <Button small minimal onClick={review}>
            {intl.get('sales_channels.details')}
          </Button>
        </td>
      </tr>
    );
  }
  /** Labels preview amounts as store totals, including unposted records. */
  function summary([currency, total]: [string, CurrencyTotals]) {
    return (
      <div key={currency} className={styles.summary}>
        <span>
          {intl.get('sales_channels.total')}{' '}
          <strong>{money(total.sales, currency)}</strong>
        </span>
        <span>
          {intl.get('sales_channels.tax')}{' '}
          <strong>{money(total.tax, currency)}</strong>
        </span>
        <span>
          {intl.get('sales_channels.refunds')}{' '}
          <strong>{money(total.refunds, currency)}</strong>
        </span>
      </div>
    );
  }

  return (
    <section className={styles.register}>
      <div className={styles.toolbar}>
        <div>
          <h3>{intl.get('sales_channels.orders')}</h3>
          <div className={Classes.TEXT_MUTED}>
            {intl.get('sales_channels.counts', {
              total: records.length,
              review: reviewCount,
            })}
          </div>
        </div>
        <div className={styles.group}>
          <InputGroup
            leftIcon="search"
            type="search"
            placeholder={intl.get('sales_channels.search')}
            aria-label={intl.get('sales_channels.search')}
            value={search}
            onChange={searchOrders}
          />
          <HTMLSelect
            value={filter}
            aria-label={intl.get('sales_channels.status')}
            onChange={filterOrders}
            options={statuses.map(statusOption)}
          />
        </div>
      </div>
      <div className={styles.tableScroll}>
        <table className={styles.table}>
          <thead>
            <tr>
              <th>{intl.get('sales_channels.order')}</th>
              <th>{intl.get('date')}</th>
              <th>{intl.get('sales_channels.method')}</th>
              <th className={styles.amount}>
                {intl.get('sales_channels.total')}
              </th>
              <th className={styles.amount}>
                {intl.get('sales_channels.refunds')}
              </th>
              <th>{intl.get('sales_channels.status')}</th>
              <th aria-label={intl.get('sales_channels.details')} />
            </tr>
          </thead>
          <tbody>{rows.slice(start, start + pageSize).map(renderRow)}</tbody>
        </table>
      </div>
      {!rows.length && (
        <p className={styles.empty}>{intl.get('sales_channels.no_matches')}</p>
      )}
      {Array.from(totals, summary)}
      {lastPage > 0 && (
        <div className={styles.pager}>
          <Button
            icon="chevron-left"
            aria-label={intl.get('sales_channels.previous')}
            disabled={currentPage === 0}
            onClick={previous}
          />
          {currentPage + 1} / {lastPage + 1}
          <Button
            icon="chevron-right"
            aria-label={intl.get('sales_channels.next')}
            disabled={currentPage === lastPage}
            onClick={next}
          />
        </div>
      )}
    </section>
  );
}

interface OrderProps extends ChannelDialogProps {
  record: ChannelRecord;
  mappings: () => void;
}

/** Reviews immutable source amounts and requires explicit approval of each eligible sale. */
export function OrderDialog({
  record,
  channel,
  close,
  busy,
  submit,
  mappings,
}: OrderProps) {
  const [confirmed, setConfirmed] = useState(false);
  const woo = channel.provider === 'woocommerce';
  const cashOnDelivery = woo && record.method === 'cod';
  const { openDrawer } = useDrawerActions();
  const ability = useAbilityContext();
  const active = channel.configured && channel.status === 'connected';
  const posted =
    record.status === 'posted' || !!record.invoiceId || !!record.paymentId;
  const ready =
    active &&
    !posted &&
    record.status === 'ready' &&
    !record.issues.length &&
    channel.canPost;
  const mapping = channel.mappings;
  const accounts = useAccounts(undefined, { enabled: ready });
  const customer = useCustomer(ready ? mapping?.customerId : undefined);
  const labels = new Map<number, string>();
  for (const account of accounts.data ?? [])
    labels.set(account.id, account.name);
  const gateway = mapping?.gateways.find(
    /** Finds the clearing destination bound to this payment method. */
    (row) => row.method === record.method,
  );
  const clearing = gateway && labels.get(gateway.clearingAccountId);
  const incomeIds = {
    product: mapping?.salesAccountId,
    shipping: mapping?.shippingAccountId,
    fee: mapping?.feeAccountId,
  };
  const orderUrl = orderAdminUrl(channel, record);

  /** Opens the linked invoice in the native drawer. */
  function viewInvoice() {
    close();
    openDrawer(DRAWERS.INVOICE_DETAILS, { invoiceId: record.invoiceId });
  }
  /** Opens the linked collection in the native drawer. */
  function viewPayment() {
    close();
    openDrawer(DRAWERS.PAYMENT_RECEIVED_DETAILS, {
      paymentReceiveId: record.paymentId,
    });
  }
  /** Requires a fresh confirmation on every dialog open. */
  function checkPayment(event: ChangeEvent<HTMLInputElement>) {
    setConfirmed(event.currentTarget.checked);
  }
  /** Posts only the reviewed order revision. */
  function post() {
    if (ready && confirmed)
      submit({
        type: 'record',
        id: record.id,
        revision: record.revision,
        action: 'post',
      });
  }
  /** Excludes an unposted order or sends a previously excluded one back for review. */
  function toggleExclude() {
    submit({
      type: 'record',
      id: record.id,
      revision: record.revision,
      action: record.status === 'excluded' ? 'restore' : 'exclude',
    });
  }
  /** Formats a line or order total in the source currency. */
  function format(value: number) {
    return money(value, record.currency);
  }
  /** Shows product quantities and separates pre-tax income from sales tax. */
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
              {record.taxLabels?.[line.rateId] ??
                intl.get('sales_channels.rate', { id: line.rateId })}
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
      title={
        intl.get('sales_channels.order') + ' ' + orderName(channel, record)
      }
      className={styles.wideDialog}
    >
      <DialogBody>
        <div className={styles.group}>
          <OrderStatus order={record} />
          <span>
            {orderDate(record.date)} · {record.sourceStatus}
          </span>
          {orderUrl && (
            <a href={orderUrl} target="_blank" rel="noopener noreferrer">
              {intl.get('sales_channels.' + channel.provider + '.view_store')}
            </a>
          )}
        </div>
        {channel.provider === 'stripe' && (
          <p>
            <bdi>{record.orderId}</bdi>
          </p>
        )}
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
        </div>
        {record.refundTotal > 0 && (
          <p>{intl.get('sales_channels.refund_hint')}</p>
        )}
        {ready && (
          <>
            <p>
              {intl.get('sales_channels.destination', {
                customer: customer.data?.displayName ?? '—',
                account: clearing ?? '—',
              })}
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
                  date: orderDate(record.date),
                },
              )}
            />
          </>
        )}
        {record.status === 'ready' && !channel.canPost && (
          <p>
            {intl.get(
              woo
                ? 'sales_channels.permission'
                : 'sales_channels.' + channel.provider + '.preview_only',
            )}
          </p>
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
                {intl.get('sales_channels.post')}
              </Button>
            )}
          </>
        }
      />
    </Dialog>
  );
}
