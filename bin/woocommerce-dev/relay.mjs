import { readFileSync } from "node:fs";
import { request } from "node:http";
import { createServer } from "node:https";

const port = Number(process.argv[2]);
const host = "bc-woo-callback.test";
const callback = "/api/sales-channels/woocommerce/authorize/callback";
const webhook =
  /^\/api\/sales-channels\/woocommerce\/webhooks\/[A-Za-z0-9_-]{38,256}$/;

/**
 * Return just the status so the store never receives API details.
 */
function finish(res, code) {
  if (res.writableEnded || res.destroyed) return;
  res.writeHead(code, {
    "Cache-Control": "no-store",
    "Content-Length": "0",
    Connection: "close",
  });
  res.end();
}

/**
 * Forward only WooCommerce callbacks, setup pings and byte-exact order deliveries.
 */
async function forward(req, res) {
  if (req.headers.host !== host && req.headers.host !== host + ":443")
    return finish(res, 421);
  const delivery = webhook.test(req.url);
  if (req.url !== callback && !delivery) return finish(res, 404);
  if (req.method !== "POST") return finish(res, 405);

  const type = req.headers["content-type"]?.split(";")[0].trim().toLowerCase();
  const ping = delivery && type === "application/x-www-form-urlencoded";
  if (!ping && type !== "application/json") return finish(res, 415);
  const limit = delivery && !ping ? 5 * 1024 * 1024 : 4096;
  if (Number(req.headers["content-length"]) > limit) return finish(res, 413);

  let size = 0;
  const chunks = [];
  for await (const chunk of req) {
    size += chunk.length;
    if (size > limit) return finish(res, 413);
    chunks.push(chunk);
  }
  const headers = { "Content-Type": type, "Content-Length": size };
  if (delivery) {
    for (const name of [
      "x-wc-webhook-signature",
      "x-wc-webhook-topic",
      "x-wc-webhook-id",
    ]) {
      if (req.headers[name]) headers[name] = req.headers[name];
    }
  }
  const upstream = request({
    host: "host.docker.internal",
    port,
    path: req.url,
    method: "POST",
    headers,
    signal: AbortSignal.timeout(15000),
  });
  /**
   * Discard upstream response bodies and never relay redirects.
   */
  upstream.on("response", function onResponse(response) {
    response.resume();
    const status = response.statusCode;
    finish(
      res,
      status === 200 || (status >= 400 && status < 500) ? status : 502,
    );
  });
  /**
   * Hide transport errors from the caller.
   */
  upstream.on("error", function onError() {
    finish(res, 502);
  });
  upstream.end(Buffer.concat(chunks, size));
}

createServer(
  {
    key: readFileSync("/run/relay/server.key"),
    cert: readFileSync("/run/relay/server.pem"),
    minVersion: "TLSv1.2",
    requestTimeout: 15000,
    headersTimeout: 10000,
  },
  /**
   * Reject malformed requests without logging their contents.
   */
  function handle(req, res) {
    forward(req, res).catch(
      /**
       * Handle an interrupted request body.
       */
      function onError() {
        finish(res, 400);
      },
    );
  },
).listen(443, "0.0.0.0");
