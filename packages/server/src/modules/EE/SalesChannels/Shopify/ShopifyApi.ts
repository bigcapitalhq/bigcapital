import {
  BadGatewayException,
  ForbiddenException,
  Injectable,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import axios from 'axios';
import { jwtVerify } from 'jose';
import { z } from 'zod';

export interface ShopifySession {
  shopId?: string;
  shop: string;
  accessToken: string;
}

const domain = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.myshopify\.com$/;
const token = z.string().min(1).max(4096);
const offline = z.object({
  access_token: token,
  expires_in: z.number().int().positive(),
  refresh_token: token,
  refresh_token_expires_in: z.number().int().positive(),
  scope: z.string().optional(),
});
const online = z.object({
  access_token: token,
  associated_user: z.object({ account_owner: z.literal(true) }),
});
const graphql = z.object({
  data: z.record(z.unknown()).nullish(),
  errors: z
    .array(z.object({ extensions: z.object({ code: z.string() }) }))
    .optional(),
  extensions: z.object({ cost: z.unknown() }).nullish(),
});
const queryCost = z.object({
  requestedQueryCost: z.number().finite().positive(),
  throttleStatus: z.object({
    maximumAvailable: z.number().finite().nonnegative().optional(),
    currentlyAvailable: z.number().finite().nonnegative(),
    restoreRate: z.number().finite().positive(),
  }),
});
const maxThrottleRetries = 2;
const maxThrottleDelayMs = 3000;
const identity = z.object({
  shop: z.object({
    id: z.string().regex(/^gid:\/\/shopify\/Shop\/[1-9]\d{0,24}$/),
    myshopifyDomain: z.string().regex(domain),
  }),
  currentAppInstallation: z.object({
    accessScopes: z.array(z.object({ handle: z.string() })),
  }),
  orders: z.object({ nodes: z.array(z.object({ id: z.string() })) }),
});

export interface ShopifyGrant {
  accessToken: string;
  expiresAt: number;
  refreshToken: string;
  refreshExpiresAt: number;
}

/** Requires an exact Shopify hostname on every path that can send a credential. */
export function validShop(shop: unknown): shop is string {
  return typeof shop === 'string' && domain.test(shop);
}

/** Estimates the refill delay, returning null for reads that exceed Shopify's limits. */
function throttleDelayMs(cost: unknown, attempt: number) {
  const parsed = queryCost.safeParse(cost);
  if (!parsed.success) return 1000 * (attempt + 1);
  const { requestedQueryCost, throttleStatus } = parsed.data;
  const { maximumAvailable, currentlyAvailable, restoreRate } = throttleStatus;
  // Shopify caps a single query at 1,000 points regardless of the store's plan.
  if (
    requestedQueryCost > 1000 ||
    (maximumAvailable !== undefined && requestedQueryCost > maximumAvailable)
  )
    return null;
  const missing = requestedQueryCost - currentlyAvailable;
  return Math.min(
    maxThrottleDelayMs,
    Math.max(250, Math.ceil((1000 * missing) / restoreRate)),
  );
}

/** Converts provider responses into short-lived, rotating grants without staff details. */
function readGrant(response: unknown): ShopifyGrant {
  const parsed = offline.safeParse(response);
  if (!parsed.success)
    throw new BadGatewayException(
      'Shopify did not return an expiring grant. Reconnect the store.',
    );
  const data = parsed.data;
  if (
    data.scope !== undefined &&
    !data.scope
      .trim()
      .split(/\s*,\s*/)
      .includes('read_orders')
  )
    throw new ForbiddenException('Approve read access to Shopify orders.');
  const now = Date.now();
  return {
    accessToken: data.access_token,
    expiresAt: now + data.expires_in * 1000,
    refreshToken: data.refresh_token,
    refreshExpiresAt: now + data.refresh_token_expires_in * 1000,
  };
}

@Injectable()
export class ShopifyApi {
  /** Reads the server-side credentials for this deployment's Shopify application. */
  constructor(private readonly config: ConfigService) {}

  /** Returns a safe public identifier for the embedded App Bridge page. */
  clientId(): string {
    const value = this.config.get<string>('SHOPIFY_CLIENT_ID');
    return value && /^[a-zA-Z0-9_-]{8,128}$/.test(value) ? value : '';
  }

  /** Requires a complete app registration before accepting any Shopify request. */
  private credentials() {
    const client_id = this.clientId();
    const client_secret = this.config.get<string>('SHOPIFY_CLIENT_SECRET');
    if (!client_secret || !client_id)
      throw new ServiceUnavailableException(
        'Configure the Shopify application first.',
      );
    return { client_id, client_secret };
  }

  /** Exposes configuration readiness without disclosing either secret. */
  isConfigured(): boolean {
    return (
      !!this.clientId() && !!this.config.get<string>('SHOPIFY_CLIENT_SECRET')
    );
  }

  /** Validates the embedded user and derives the shop exclusively from the signed destination. */
  async authenticate(authorization: string) {
    const { client_id, client_secret } = this.credentials();
    const bearer = /^Bearer ([\w-]+\.[\w-]+\.[\w-]+)$/.exec(
      authorization ?? '',
    )?.[1];
    if (!bearer) throw new UnauthorizedException();
    try {
      const { payload } = await jwtVerify(bearer, Buffer.from(client_secret), {
        algorithms: ['HS256'],
        audience: client_id,
        requiredClaims: ['exp', 'nbf', 'iat', 'sub', 'iss', 'dest'],
        maxTokenAge: '90s',
      });
      const shop =
        typeof payload.dest === 'string' ? payload.dest.slice(8) : '';
      if (
        !validShop(shop) ||
        payload.dest !== 'https://' + shop ||
        payload.iss !== payload.dest + '/admin' ||
        payload.aud !== client_id ||
        typeof payload.sub !== 'string' ||
        !payload.sub.trim()
      )
        throw new UnauthorizedException();
      return { shop, bearer, user: payload.sub };
    } catch {
      throw new UnauthorizedException('Reopen the app in Shopify Admin.');
    }
  }

  /** Sends bounded requests only to Shopify without forwarding a token to redirects or logging Axios errors. */
  private async post(
    shop: string,
    path: string,
    body: object,
    accessToken?: string,
  ) {
    if (!validShop(shop))
      throw new UnauthorizedException('Invalid Shopify domain.');
    try {
      const response = await axios.post<unknown>(
        'https://' + shop + '/admin/' + path,
        body,
        {
          headers: accessToken ? { 'X-Shopify-Access-Token': accessToken } : {},
          maxRedirects: 0,
          maxContentLength: 8 * 1024 * 1024,
          timeout: 12000,
          signal: AbortSignal.timeout(15000),
        },
      );
      return response.data;
    } catch (error) {
      const status = axios.isAxiosError(error)
        ? error.response?.status
        : undefined;
      if (status === 401 || status === 403 || (status === 400 && !accessToken))
        throw new ForbiddenException(
          'Shopify access was denied. Check permissions or reconnect the store.',
        );
      throw new BadGatewayException(
        'Shopify did not complete the request. Please try again.',
      );
    }
  }

  /** Rejects partial GraphQL responses so a redaction or throttle cannot become a missing transaction. */
  async query<T>(
    session: ShopifySession,
    query: string,
    variables: Record<string, unknown> = {},
  ): Promise<T> {
    const readOnly = /^\s*(?:query\b|\{)/.test(query);
    for (let attempt = 0; attempt <= maxThrottleRetries; attempt++) {
      const response = await this.post(
        session.shop,
        'api/2026-10/graphql.json',
        { query, variables },
        session.accessToken,
      );
      const result = graphql.safeParse(response);
      if (!result.success) break;
      const { data, errors, extensions } = result.data;
      // Each query validates its specific response before using the data.
      if (!errors?.length && data) return data as T;
      if (
        !readOnly ||
        attempt === maxThrottleRetries ||
        !errors?.length ||
        errors.some(
          /** A permanent error must fail even when another field is throttled. */
          (error) => error.extensions.code !== 'THROTTLED',
        )
      )
        break;
      const delay = throttleDelayMs(extensions?.cost, attempt);
      if (delay === null) break;
      await new Promise<void>(
        /** Pause only this read while Shopify restores available points. */
        (resolve) => setTimeout(resolve, delay),
      );
    }
    throw new BadGatewayException(
      'Shopify returned incomplete data. Check order access or retry the preview.',
    );
  }

  /** Exchanges an App Bridge ID token for the specified access mode. */
  private exchange(shop: string, bearer: string, mode: 'online' | 'offline') {
    return this.post(shop, 'oauth/access_token', {
      ...this.credentials(),
      grant_type: 'urn:ietf:params:oauth:grant-type:token-exchange',
      subject_token: bearer,
      subject_token_type: 'urn:ietf:params:oauth:token-type:id_token',
      requested_token_type:
        'urn:shopify:params:oauth:token-type:' + mode + '-access-token',
      ...(mode === 'offline' && { expiring: '1' }),
    });
  }

  /** Requires the store owner's Shopify session for granting ongoing workspace access. */
  async owner(shop: string, bearer: string) {
    const auth = online.safeParse(await this.exchange(shop, bearer, 'online'));
    if (!auth.success)
      throw new ForbiddenException(
        'The Shopify store owner must approve this connection.',
      );
    return this.probe({ shop, accessToken: auth.data.access_token });
  }

  /** Checks the immutable shop and actual order read permission with a minimal query. */
  async probe(session: ShopifySession) {
    const data = identity.safeParse(
      await this.query(
        session,
        `query BigcapitalShop {
      shop { id myshopifyDomain }
      currentAppInstallation { accessScopes { handle } }
      orders(first: 1) { nodes { id } }
    }`,
      ),
    );
    if (
      !data.success ||
      data.data.shop.myshopifyDomain !== session.shop ||
      !data.data.currentAppInstallation.accessScopes.some(
        /** Require the exact read grant declared by the connector. */
        (scope) => scope.handle === 'read_orders',
      )
    )
      throw new ForbiddenException(
        'Check the Shopify store and its order permissions.',
      );
    return data.data.shop.id;
  }

  /** Requests an offline token only after explicit owner approval. */
  async authorize(shop: string, bearer: string) {
    return readGrant(await this.exchange(shop, bearer, 'offline'));
  }

  /** Exchanges the most recent refresh token for both replacement tokens. */
  async refresh(shop: string, refreshToken: string) {
    return readGrant(
      await this.post(shop, 'oauth/access_token', {
        ...this.credentials(),
        grant_type: 'refresh_token',
        refresh_token: refreshToken,
      }),
    );
  }
}
