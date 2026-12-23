import {
  BadGatewayException,
  BadRequestException,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import * as moment from 'moment-timezone';
import Stripe from 'stripe';
import type { OrderSnapshot } from '@/modules/SalesChannels/ChannelOrderPreview';
import { restrictedKeyPattern } from './StripeChannel.dto';
import { snapshotStripeCheckout } from './StripeCheckout.snapshot';

type Window = { from: Date; to: Date };
const sessionLimit = 500;
const lineLimit = 100;
const pageSize = 100;
const expand = ['payment_intent.latest_charge.refunds', 'shipping_cost.taxes'];
const listExpand = expand.map(
  /** Expand the same evidence for every session on a list page. */
  (field) => 'data.' + field,
);

/** Keeps each workspace credential isolated from Stripe billing and invoice payments. */
function client(key: string): Stripe {
  if (!restrictedKeyPattern.test(key))
    throw new BadRequestException('Enter a restricted Stripe API key.');
  return new Stripe(key, {
    apiVersion: '2024-06-20',
    timeout: 10000,
    maxNetworkRetries: 1,
    telemetry: false,
  });
}

/** Discards Stripe error messages and headers, which can contain credentials or buyer data. */
async function request<T>(response: Promise<T>): Promise<T> {
  try {
    return await response;
  } catch (error) {
    if (error?.statusCode === 401 || error?.statusCode === 403)
      throw new ForbiddenException(
        'Stripe denied access. Check the restricted key and its read permissions.',
      );
    throw new BadGatewayException(
      'Stripe could not complete the request. Please try again.',
    );
  }
}

/** Rejects partial responses before the register replaces a previous preview. */
function incomplete(): never {
  throw new BadGatewayException(
    'Stripe returned incomplete or inconsistent Checkout data. Refresh the preview.',
  );
}

/** Enforces distinct identities and a nonempty continuation for both paginated endpoints. */
function checkPage<T extends { id: string }>(
  page: Stripe.ApiList<T>,
  seen: Set<string>,
  limit: number,
): void {
  if (
    page?.object !== 'list' ||
    !Array.isArray(page.data) ||
    typeof page.has_more !== 'boolean' ||
    page.data.length > limit ||
    (!page.data.length && (page.has_more || seen.size))
  )
    incomplete();
  for (const item of page.data) {
    if (typeof item?.id !== 'string' || seen.has(item.id)) incomplete();
    seen.add(item.id);
  }
}

/** Requires the session identity and the credential to refer to the same Stripe mode. */
function validSessionId(id: string, live: boolean): boolean {
  return live
    ? /^cs_live_[A-Za-z0-9]{1,247}$/.test(id)
    : /^cs_test_[A-Za-z0-9]{1,247}$/.test(id);
}

/** Verifies the Checkout envelope before using its ID as a path or cursor. */
function checkSession(session: Stripe.Checkout.Session, live: boolean): void {
  if (
    session?.object !== 'checkout.session' ||
    !validSessionId(session.id, live) ||
    session.livemode !== live ||
    session.status !== 'complete' ||
    !['payment', 'subscription', 'setup'].includes(session.mode) ||
    !Number.isSafeInteger(session.created) ||
    session.created <= 0 ||
    (session.mode === 'payment' && !/^[a-z]{3}$/.test(session.currency))
  )
    incomplete();
}

@Injectable()
export class StripeCheckoutClient {
  /** Verifies account ownership and Checkout access without retaining a probe response. */
  async verify(restrictedKey: string): Promise<string> {
    const stripe = client(restrictedKey);
    const account = await request(stripe.accounts.retrieve());
    if (!/^acct_[A-Za-z0-9]{1,79}$/.test(account?.id)) incomplete();
    const page = await request(
      stripe.checkout.sessions.list({
        status: 'complete',
        limit: 1,
        expand: listExpand,
      }),
    );
    checkPage(page, new Set(), 1);
    if (page.data.length)
      checkSession(page.data[0], restrictedKey.startsWith('rk_live_'));
    return account.id;
  }

  /** Reads completed one-time sessions by creation time within the workspace calendar window. */
  async scan(
    restrictedKey: string,
    window: Window,
    timezone: string,
  ): Promise<OrderSnapshot[]> {
    const { from, to } = window;
    if (
      !moment.tz.zone(timezone) ||
      !(from < to) ||
      moment.tz(to, timezone).diff(moment.tz(from, timezone), 'days', true) > 31
    )
      throw new BadRequestException('Select up to 31 days for Stripe preview.');
    const stripe = client(restrictedKey);
    const live = restrictedKey.startsWith('rk_live_');
    const created = { gte: from.getTime() / 1000, lt: to.getTime() / 1000 };
    const seen = new Set<string>();
    const snapshots: OrderSnapshot[] = [];
    let previous = created.lt;
    let after: string;
    do {
      const page = await request(
        stripe.checkout.sessions.list({
          created,
          status: 'complete',
          limit: pageSize,
          expand: listExpand,
          ...(after && { starting_after: after }),
        }),
      );
      checkPage(page, seen, pageSize);
      if (
        seen.size > sessionLimit ||
        (page.has_more && seen.size === sessionLimit)
      )
        throw new BadRequestException(
          'More than 500 completed Stripe sessions. Select a shorter date range.',
        );
      const payments: Stripe.Checkout.Session[] = [];
      for (const session of page.data) {
        checkSession(session, live);
        if (
          session.created < created.gte ||
          session.created >= created.lt ||
          session.created > previous
        )
          incomplete();
        previous = session.created;
        if (session.mode === 'payment') payments.push(session);
      }
      for (let start = 0; start < payments.length; start += 2) {
        const batch = payments.slice(start, start + 2).map(
          /** Limit concurrent line reads per account to avoid bursts against Stripe. */
          (session) => this.snapshot(stripe, session, timezone, window),
        );
        snapshots.push(...(await Promise.all(batch)));
      }
      after = page.has_more ? page.data[page.data.length - 1].id : undefined;
    } while (after);
    return snapshots;
  }

  /** Rebuilds the approval evidence from the original session and its current charge. */
  async read(
    restrictedKey: string,
    orderId: string,
    timezone: string,
  ): Promise<OrderSnapshot> {
    const live = restrictedKey.startsWith('rk_live_');
    if (!validSessionId(orderId, live))
      throw new BadRequestException('Invalid Stripe Checkout session ID.');
    const stripe = client(restrictedKey);
    const session = await request(
      stripe.checkout.sessions.retrieve(orderId, { expand }),
    );
    checkSession(session, live);
    if (session.id !== orderId || session.mode !== 'payment') incomplete();
    return this.snapshot(stripe, session, timezone);
  }

  /** Retrieves every line and its tax breakdown before projecting a sale. */
  private async snapshot(
    stripe: Stripe,
    session: Stripe.Checkout.Session,
    timezone: string,
    window?: Window,
  ): Promise<OrderSnapshot> {
    const lines: Stripe.LineItem[] = [];
    const seen = new Set<string>();
    let after: string;
    do {
      const page = await request(
        stripe.checkout.sessions.listLineItems(session.id, {
          expand: ['data.taxes'],
          limit: pageSize,
          ...(after && { starting_after: after }),
        }),
      );
      checkPage(page, seen, pageSize);
      if (
        !seen.size ||
        seen.size > lineLimit ||
        (page.has_more && seen.size === lineLimit)
      )
        incomplete();
      for (const line of page.data) {
        if (line.object !== 'item' || !/^li_[A-Za-z0-9]{1,252}$/.test(line.id))
          incomplete();
        lines.push(line);
      }
      after = page.has_more ? lines[lines.length - 1].id : undefined;
    } while (after);
    return snapshotStripeCheckout(session, lines, timezone, window);
  }
}
