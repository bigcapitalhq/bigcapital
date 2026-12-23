import { BadGatewayException, BadRequestException } from '@nestjs/common';
import axios from 'axios';
import { lookup, type LookupAddress } from 'node:dns';
import { Agent } from 'node:https';
import { BlockList, isIP, type LookupFunction } from 'node:net';
import { signWooCommerceRequest } from './WooCommerce.sign';
import { Currencies } from '@/utils/currencies';
import { localStoreOrigins, localStoreRequest } from './WooCommerce.local';
import type { WooCommerceCredentials } from './WooCommerce.types';

// WooCommerce applies one precision to a whole page, even when currencies differ.
const sourceDecimals = Math.max(
  ...Object.values(Currencies).map(
    /** Include every currency Bigcapital can display in a single scan. */
    (currency) => currency.decimal_digits,
  ),
);

const reserved = new BlockList();
const globalIPv6 = new BlockList();
globalIPv6.addSubnet('2000::', 3, 'ipv6');

// Exclude special-use, private, multicast, transition and cloud platform ranges.
for (const [network, bits] of [
  ['0.0.0.0', 8],
  ['10.0.0.0', 8],
  ['100.64.0.0', 10],
  ['127.0.0.0', 8],
  ['169.254.0.0', 16],
  ['172.16.0.0', 12],
  ['192.0.0.0', 24],
  ['192.0.2.0', 24],
  ['192.31.196.0', 24],
  ['192.52.193.0', 24],
  ['192.88.99.0', 24],
  ['192.168.0.0', 16],
  ['192.175.48.0', 24],
  ['198.18.0.0', 15],
  ['198.51.100.0', 24],
  ['203.0.113.0', 24],
  ['224.0.0.0', 3],
] as const) {
  reserved.addSubnet(network, bits);
}
reserved.addAddress('168.63.129.16');
reserved.addSubnet('2001::', 23, 'ipv6');
reserved.addSubnet('2001:db8::', 32, 'ipv6');
reserved.addSubnet('2002::', 16, 'ipv6');
reserved.addSubnet('2620:4f:8000::', 48, 'ipv6');
reserved.addSubnet('3fff::', 20, 'ipv6');

/** Allows public IPv4 and globally routable IPv6 addresses only. */
function publicAddress({ address, family }: LookupAddress): boolean {
  if (isIP(address) !== family) return false;
  if (family === 4) return !reserved.check(address);
  return (
    family === 6 &&
    globalIPv6.check(address, 'ipv6') &&
    !reserved.check(address, 'ipv6')
  );
}

/** Supplies validated addresses directly to the TLS socket, preventing a second DNS lookup. */
const lookupPublicStore: LookupFunction = (hostname, options, callback) => {
  lookup(
    hostname,
    { all: true },
    /** Rejects the whole DNS response when any address is unsafe. */
    (error, addresses) => {
      if (
        error ||
        !options.all ||
        !addresses.length ||
        !addresses.every(publicAddress)
      ) {
        callback(new Error('Cannot resolve a public store address.'), []);
        return;
      }
      callback(null, addresses);
    },
  );
};

/** Accepts an exact local development origin or a public HTTPS store with its subdirectory. */
export function canonicalStoreUrl(input: string): string {
  const value = input.trim();
  const localOrigins = localStoreOrigins();
  const origin = value.toLowerCase().replace(/\/$/, '');
  if (localOrigins.includes(origin)) return origin;

  const invalid = new BadRequestException(
    localOrigins.length
      ? 'Enter a public HTTPS store URL or a configured local address (' +
        localOrigins.join(', ') +
        ').'
      : 'Enter the public HTTPS store URL without credentials, a port, query or fragment.',
  );
  if (!/^https:\/\//i.test(value) || /[\s@?#\\]/.test(value)) throw invalid;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw invalid;
  }
  // Node bypasses custom DNS lookup for literal addresses, including alternate IPv4 forms.
  if (
    url.protocol !== 'https:' ||
    url.port ||
    url.username ||
    url.password ||
    !url.hostname.includes('.') ||
    isIP(url.hostname) ||
    !/^[a-z0-9.-]+$/.test(url.hostname) ||
    url.hostname.endsWith('.') ||
    url.hostname.endsWith('.localhost')
  ) {
    throw invalid;
  }
  return url.origin + url.pathname.replace(/\/+$/, '');
}

/** Pins public HTTPS requests to validated addresses and signs native credentials. */
function publicStoreRequest(
  origin: string,
  resource: string,
  params: Record<string, string | number>,
  credentials: WooCommerceCredentials,
) {
  const agentOptions = {
    autoSelectFamily: true,
    lookup: lookupPublicStore,
    rejectUnauthorized: true,
  };
  const url = origin + '/wp-json/wc/v3/' + resource;
  const request = { url, httpsAgent: new Agent(agentOptions), params };
  // WooCommerce does not sign its callback. Never forward an issued secret to
  // a URL that may differ from the store where the merchant approved access.
  if (credentials.signed) {
    return {
      ...request,
      headers: {
        Authorization: signWooCommerceRequest(url, params, credentials),
      },
    };
  }
  return {
    ...request,
    auth: {
      username: credentials.consumerKey,
      password: credentials.consumerSecret,
    },
    headers: {},
  };
}

/** Reads a single bounded REST response with no redirects, proxy overrides or credential-bearing errors. */
export async function readWooCommerce(
  storeUrl: string,
  credentials: WooCommerceCredentials,
  resource: string,
  params: Record<string, string | number>,
) {
  const origin = canonicalStoreUrl(storeUrl);
  const query = { dp: sourceDecimals, ...params };
  const local = origin.startsWith('http://');
  const { url, headers, ...options } = local
    ? localStoreRequest(origin, resource, query, credentials)
    : publicStoreRequest(origin, resource, query, credentials);
  try {
    const response = await axios.get<unknown>(url, {
      ...options,
      proxy: false,
      maxRedirects: 0,
      signal: AbortSignal.timeout(10_000),
      maxContentLength: 5 * 1024 * 1024,
      decompress: false,
      headers: {
        ...headers,
        Accept: 'application/json',
        'Accept-Encoding': 'identity',
      },
    });
    return {
      data: response.data,
      total: response.headers['x-wp-total'],
      pages: response.headers['x-wp-totalpages'],
    };
  } catch (error) {
    const status = axios.isAxiosError(error) && error.response?.status;
    if (status === 401 || status === 403) {
      throw new BadRequestException(
        'WooCommerce denied access. Check the API keys and order read permissions.',
      );
    }
    if (status === 404) {
      throw new BadRequestException(
        'WooCommerce could not find the requested resource. Check the store URL, REST API and refund support.',
      );
    }
    if (status === 429) {
      throw new BadGatewayException(
        'WooCommerce rate limit reached. Try again later.',
      );
    }
    throw new BadGatewayException(
      local
        ? 'Could not reach the local WooCommerce store. Check the local address and port.'
        : 'Could not read WooCommerce. Check the public HTTPS address and store availability.',
    );
  }
}
