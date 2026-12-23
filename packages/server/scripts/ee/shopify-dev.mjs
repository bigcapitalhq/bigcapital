import { execFileSync, spawn } from 'node:child_process';
import { X509Certificate } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { createServer as createSecureServer } from 'node:https';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';

const api = 'http://127.0.0.1:3000';
const ngrok = process.argv.includes('--ngrok');
const local = !ngrok && !process.argv.includes('--cloudflare');
const base = '/api/sales-channels/shopify';
const page = base + '/app';
const uninstall = base + '/webhooks/uninstalled';
const routes = new Set([
  'GET ' + page,
  'POST ' + page + '/session',
  'POST ' + page + '/inspect',
  'POST ' + page + '/approve',
  'POST ' + uninstall,
]);

/** Forward only Shopify authentication headers and preserve the original signed webhook bytes. */
function requestOptions(req, path) {
  const options = {
    method: req.method,
    redirect: 'error',
    signal: AbortSignal.timeout(60000),
  };
  if (req.method === 'GET') return options;
  const headers = { 'content-type': 'application/json' };
  const allowed =
    path === uninstall
      ? [
          'x-shopify-hmac-sha256',
          'x-shopify-topic',
          'x-shopify-shop-domain',
          'x-shopify-triggered-at',
        ]
      : ['authorization'];
  for (const name of allowed) {
    if (req.headers[name]) headers[name] = req.headers[name];
  }
  return { ...options, headers, body: req, duplex: 'half' };
}

/** Keep every accounting route private, including the Bigcapital side of the pairing flow. */
async function forward(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (local && req.method === 'GET' && req.url === '/') {
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    return res.end(
      'Bigcapital is listening on localhost. Open the installed app in Shopify Admin to enter your pairing code.',
    );
  }
  const [rawPath, query] = req.url.split('?', 2);
  const path = rawPath.replace(/\/$/, '');
  if (!routes.has(req.method + ' ' + path)) return res.writeHead(404).end();
  const target = new URL(path, api);
  if (path === page) {
    const shop = new URLSearchParams(query).get('shop');
    if (shop) target.searchParams.set('shop', shop);
  }
  try {
    const upstream = await fetch(target, requestOptions(req, path));
    const body = await upstream.arrayBuffer();
    for (const name of [
      'content-type',
      'content-security-policy',
      'referrer-policy',
    ]) {
      if (upstream.headers.has(name))
        res.setHeader(name, upstream.headers.get(name));
    }
    res.writeHead(upstream.status).end(Buffer.from(body));
  } catch {
    res.writeHead(502).end('Check that Bigcapital is running on port 3000.');
  }
}

/** Print the complete URLs needed in Shopify's Dev Dashboard without logging any requests. */
function report(line) {
  let url;
  if (ngrok) {
    if (!line.startsWith('{')) {
      const error = line.match(/ERR_NGROK_\d+/)?.[0];
      if (error) console.error(error);
      return;
    }
    const event = JSON.parse(line);
    if (event.lvl === 'eror' || event.lvl === 'error')
      console.error(event.msg, event.err?.match(/ERR_NGROK_\d+/)?.[0] ?? '');
    if (event.msg === 'started tunnel' && event.url?.startsWith('https://'))
      url = event.url;
  } else {
    url = line.match(
      /https:\/\/(?!api\.)[a-z0-9-]+\.trycloudflare\.com(?=\s|$)/,
    )?.[0];
    if (!url && !/\bINF\b/.test(line)) console.error(line);
  }
  if (!url) return;
  console.log('Shopify App URL  ' + url + page);
  console.log('Uninstall webhook  ' + url + uninstall);
}

/** Start a development tunnel to the restricted loopback listener. */
function start() {
  const origin = 'http://127.0.0.1:' + server.address().port;
  const command = ngrok ? 'ngrok' : 'cloudflared';
  const tunnel = spawn(
    command,
    ngrok
      ? ['http', origin, '--inspect=false', '--log=stderr', '--log-format=json']
      : ['tunnel', '--no-autoupdate', '--protocol', 'http2', '--url', origin],
    { stdio: ['ignore', 'inherit', 'pipe'] },
  );
  createInterface({ input: tunnel.stderr }).on('line', report);

  /** Close both processes when the developer stops the command. */
  function stop() {
    server.close();
    server.closeAllConnections();
    tunnel.kill('SIGTERM');
  }
  process.once('SIGTERM', stop);
  process.once('SIGINT', stop);
  tunnel.once(
    'error',
    /** Explain the local CLI prerequisite. */
    function failed(error) {
      console.error(
        'Cannot start ' + command + '. Check your installation.',
        error.message,
      );
      process.exitCode = 1;
    },
  );
  tunnel.once(
    'close',
    /** Release the listener if the tunnel stops. */
    function closed(code) {
      server.close();
      process.exitCode ||= code ?? 0;
    },
  );
}

/** Reuse a short-lived, non-CA localhost certificate without modifying the system trust store. */
function localCredentials() {
  const dir = join(homedir(), '.config', 'bigcapital', 'shopify-local');
  const cert = join(dir, 'localhost.pem');
  const key = join(dir, 'localhost-key.pem');
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  if (!existsSync(cert) && !existsSync(key)) {
    execFileSync(
      'openssl',
      [
        'req',
        '-x509',
        '-newkey',
        'rsa:2048',
        '-nodes',
        '-sha256',
        '-days',
        '30',
        '-subj',
        '/CN=localhost',
        '-addext',
        'subjectAltName=DNS:localhost,IP:127.0.0.1',
        '-addext',
        'basicConstraints=critical,CA:FALSE',
        '-addext',
        'extendedKeyUsage=serverAuth',
        '-keyout',
        key,
        '-out',
        cert,
      ],
      { stdio: 'pipe' },
    );
  }
  const certificate = new X509Certificate(readFileSync(cert));
  if (Date.parse(certificate.validTo) <= Date.now()) {
    throw new Error('Renew the expired localhost certificate in ' + dir);
  }
  console.log('Local certificate  ' + cert);
  console.log('SHA-256  ' + certificate.fingerprint256);
  return { cert: certificate.toString(), key: readFileSync(key) };
}

/** Show the stable application URL after binding to loopback. */
function ready() {
  console.log('Shopify App URL  https://localhost:3458' + page);
}

const server = local
  ? createSecureServer(localCredentials(), forward)
  : createServer(forward);
server.listen(local ? 3458 : 0, '127.0.0.1', local ? ready : start);
