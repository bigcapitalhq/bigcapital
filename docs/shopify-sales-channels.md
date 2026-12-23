# Shopify for Bigcapital Sales Channels

**Development pilot and delivery plan · 23 December 2026**

A merchant should be able to follow a Shopify order through **invoice → payment → Shopify Payments balance → bank deposit** and explain every difference. Start by importing one reviewed order at a time. Use Bigcapital's existing accounting commands and keep Shopify read-only. A bank deposit settles money already earned.

**First demonstration.** Connect a Shopify development store and a WooCommerce store to the same test organization. Preview two orders both named `#1001`, one from each store. Verify that Shopify test payments are blocked. Then run the same scenario in a disposable tenant with a simulated successful live payment supplied by a test adapter. Approve once, replay the request and receive the same two document links. Simulate a partial refund and show a warning beside the original links. The WooCommerce record stays unchanged.

**Dependency.** The [WooCommerce pilot at 12ad3a9c7](https://github.com/bigcapitalhq/bigcapital/tree/12ad3a9c7d64d3587516813e0cc723bed1bbeebe/packages/server/src/modules/SalesChannels) is on `feat/woocommerce-sales-channels`. The [develop revision inspected](https://github.com/bigcapitalhq/bigcapital/tree/54b1d92cc4cb366f7ec8423fdbe1239278cb61d6) does not include it. The implementation on `feat/shopify-sales-channels` builds directly on that revision. Land the WooCommerce foundation first or include it when deploying the pilot.

[Development pilot](#development-pilot) · [Scope](#scope-and-decisions) · [Merchant workflow](#merchant-workflow) · [Installation](#installation-and-data-access) · [Sync](#import-and-recovery) · [Accounting](#accounting-contract) · [Engineering](#implementation-map) · [Delivery](#delivery-plan) · [Release checks](#release-checks)

## Development pilot

The current branch supports pairing, manual previews, account and tax mapping, order review, optional posting, pause, disconnect and signed uninstall handling. The Shopify Admin page handles pairing only. Use Bigcapital for review and all accounting actions. The sections after this guide describe the wider delivery plan and its release criteria.

### Connect a local Bigcapital server

Keep `BASE_URL=http://localhost:4000` and the API on port 3000. After configuring credentials and migrations below, run `pnpm run dev:shopify` from the repository root. It starts an HTTPS proxy bound to loopback and forwards only the Shopify app, its three session and approval endpoints, and the signed uninstall endpoint. Bigcapital management routes return 404 on this listener.

1. On first use the command uses OpenSSL to generate a 30-day, self-signed server certificate in `~/.config/bigcapital/shopify-local`. It prints the certificate path and SHA-256 fingerprint. Keep the private key local. The command leaves browser trust settings unchanged.
2. Verify the fingerprint, then trust that certificate for SSL in your user account. On macOS, use `security add-trusted-cert -r trustRoot -p ssl -k "$HOME/Library/Keychains/login.keychain-db" "$HOME/.config/bigcapital/shopify-local/localhost.pem"`. Confirm [the local HTTPS check](https://localhost:3458/) loads without a certificate warning. When done, remove this certificate's trust with `security remove-trusted-cert "$HOME/.config/bigcapital/shopify-local/localhost.pem"`. To renew an expired certificate, remove its trust and move the old certificate and key out of the directory before restarting.
3. In [Shopify Dev Dashboard](https://dev.shopify.com/dashboard), open the development app and create a version. Set **App URL** to `https://localhost:3458/api/sales-channels/shopify/app`. Enable embedding in Shopify Admin, grant `read_orders`, release the version and install it on your development store.
4. On the same computer, generate a code in [local Sales Channels](http://localhost:4000/sales-channels?provider=shopify). Open the installed app from Shopify Admin as the store owner. Shopify supplies the signed session there. Enter the code, check the workspace, approve and return to Bigcapital to verify the shop and finish.

Shopify's [localhost limitations](https://shopify.dev/docs/apps/build/cli-for-apps/networking-options) apply. Shopify's servers cannot deliver webhooks to this address. Disconnect in Bigcapital before uninstalling the app during a local test. To test webhook delivery or use another device, choose a public tunnel instead.

| Local tunnel | Command | Requirements |
|---|---|---|
| Cloudflare | `pnpm run dev:shopify --cloudflare` | Install [cloudflared](https://developers.cloudflare.com/tunnel/get-started/quick-tunnels/). The temporary hostname changes on restart. |
| ngrok | `pnpm run dev:shopify --ngrok` | Use an authenticated, up-to-date [ngrok agent](https://ngrok.com/docs/agent/cli). The script disables HTTP inspection. If the [browser warning](https://ngrok.com/docs/pricing-limits/free-plan-limits) appears, select **Visit** and reopen the embedded app. |

For a tunnel, use the printed **Shopify App URL** in step 3. Configure the printed webhook URL for `app/uninstalled` if using an absolute subscription URL. Keep the command running while testing. Stop it with Ctrl+C. If the hostname changes, update the App URL and any absolute webhook URL.

### Run a development store

1. Register a separate embedded development app and install it on a Shopify development store. Use [Shopify-managed installation](https://shopify.dev/docs/apps/build/cli-for-apps/app-configuration), [App Bridge](https://shopify.dev/docs/api/app-bridge-library) and the minimum order access described [below](#distribution-and-prerequisites). Use a public HTTPS address that routes to this deployment's API. Adapt the following fields in your Shopify app configuration, keeping the app's own client ID, name and other required fields.

   ```toml
   application_url = "https://api.example.com/api/sales-channels/shopify/app"
   embedded = true

   [access_scopes]
   scopes = "read_orders"
   use_legacy_install_flow = false

   [webhooks]
   api_version = "2026-10"

   [[webhooks.subscriptions]]
   topics = ["app/uninstalled"]
   uri = "/api/sales-channels/shopify/webhooks/uninstalled"
   ```

2. Set `SHOPIFY_CLIENT_ID` and `SHOPIFY_CLIENT_SECRET` in the root `.env`. Keep the existing `SALES_CHANNELS_ENCRYPTION_KEY` if WooCommerce already uses it. For a new installation generate it once with `openssl rand -base64 32` and keep it identical across replicas. Leave `SHOPIFY_LISTING_URL` empty for an installed development app. It accepts a Shopify App Store listing URL when one exists. Keep `SHOPIFY_POSTING_ENABLED=false` for the first run.
3. With Node 22, MariaDB and Redis available, run `pnpm run build:server`, then `pnpm run system:migrate:latest` and `pnpm run tenants:migrate:latest`. Start the API and webapp. The system table `shopify_installations` reserves a shop for one workspace. The tenant's `sales_channels.external_shop_id` pins that channel to its original shop even after disconnecting.
4. In Bigcapital open **Sales channels → Shopify → Connect Shopify** and get a code. In Shopify Admin open the installed app as the store owner. Enter the code, check the workspace name and organization ID and approve. Return to Bigcapital, verify the shop domain and finish within ten minutes. The same Bigcapital administrator must finish in the original workspace. An abandoned approval may reserve the shop for up to ten minutes.
5. Preview a short date range. Check amounts, payment dates, tax labels and exceptions against Shopify. Map a base-currency customer, income accounts, a dedicated bank clearing account, any required branch and each tax rate. Confirm non-inventory treatment. Shopify test orders always stay in review.
6. For controlled testing only, enable `SHOPIFY_POSTING_ENABLED=true` and restart the API. The flag is deployment-wide. A user with settings, invoice and payment permissions can explicitly approve an eligible sale. Re-read the linked invoice and payment and verify the gross amount in clearing. Never enable the flag just to bypass a review condition.
7. Pause to suspend imports. Disconnect to remove local credentials and release the shop. Disconnect before reconnecting to the same shop, especially after grant expiry. Uninstalling the app in Shopify also clears credentials on receipt of the signed event. Posted documents and the import register remain in Bigcapital.

### Coverage and rollout limits

- The pilot queries Admin GraphQL `2026-10` synchronously. A preview covers up to 31 workspace calendar days and reads up to 500 orders updated between the start date and scan time, then filters by activity in the selected dates. A failed scan keeps the preceding preview. A successful one replaces the visible list. The usual 60-day order creation limit can hide earlier orders with recent activity.
- Bigcapital verifies the store owner before exchanging for an expiring offline grant. It encrypts tokens and refreshes them on demand. See [Shopify's token lifecycle](https://shopify.dev/docs/apps/build/authentication-authorization/access-tokens). Scheduled refresh, recovery after an interrupted database commit, automatic order updates, history beyond the latest preview and compliance processing remain open.
- Only a fully collected, single-currency, non-inventory online sale through Shopify Payments can post. The pilot creates the first two entries of the [worked example](#worked-acceptance-fixture). Refunds and subsequent source changes trigger review on rescan. Credits, fees, payouts, stock and foreign exchange remain manual. Check prior bookkeeping and choose a cutoff before enabling posting.
- Validate with a development store before considering any live use. The automated tests simulate Shopify responses. They cannot establish live access, merchant configuration, query costs, App Store eligibility or compliance readiness. Complete the [release checks](#release-checks) before public rollout.
- To suspend posting across the deployment, disable the flag and restart the API. Disconnect before removing app credentials. Preserve the encryption key and additive schema while any channel has history. Disabling the integration leaves posted accounting documents intact.

## Scope and decisions

| Milestone | Merchant outcome | Boundary |
|---|---|---|
| Read-only preview | Connect one Shopify shop per organization alongside WooCommerce. See covered dates, totals, proposed accounts, refunds and exceptions. | No native documents, stock movements, customer messages or usage charges. |
| Reviewed sales pilot | Approve one fully collected Shopify Payments online order and open its invoice and payment. Exclude or restore a sale already handled elsewhere. | Base currency, shared customer, non-inventory accounting, recognition on collection, explicit confirmation. The merchant handles refunds, fees and payouts manually. |
| Reconciled release | Refresh automatically, review credits and returned payments, allocate fees and reconcile a Shopify Payments payout to the bank. | Each financial action still requires approval. Unresolved amounts remain visible. The sales importer works without payout access. |
| Later | Additional gateways including COD, stock and returns, POS, multiple shops, cross-currency settlement, summaries and opt-in automatic posting. | Prioritize from rejected-order counts, amounts and time spent at month end. Each extension needs new accounting fixtures. |

**Why order-level first.** [Intuit's Shopify connector](https://quickbooks.intuit.com/learn-support/en-us/help-article/sales-channels/migrate-new-quickbooks-online-e-commerce/L1yLsHvLk_US_en_US) groups transactions for payout review. [Xero](https://central.xero.com/0/article/Connect-to-Shopify-US) offers summarized sales and an intermediate balance account. [A2X](https://www.a2xaccounting.com/ecommerce-accounting-hub/how-a2x-works-with-shopify) posts payout summaries with order drill-down. Reusing Bigcapital's individual invoices gives smaller merchants traceable records now. Measure the cost of two documents per order before scaling. If volume requires summaries, enforce one posting mode per store and period, retain drill-down and prevent overlap with posted orders.

**Choose pilot merchants before enabling live posting.** Ask two merchants for sanitized examples covering an ordinary week, a refund against an older order and a complete payout. Compare their exports with a manual close. Confirm the primary gateway, fulfillment versus collection date, tax handling, permitted customer identity, currency, daily volume, inventory ownership and last period already entered. If most orders require COD, stock costing, a named customer or another recognition date, move that capability ahead of live posting. Preview can still ship.

## Merchant workflow

1. **Choose a store.** Keep the existing Sales and Preferences links to `/sales-channels`. Show WooCommerce and Shopify with connection status, last complete refresh, review count and a channel-specific action. Keep the active provider in the URL. Restore a returning WooCommerce authorization to its original flow.
2. **Connect Shopify.** Open the Shopify listing. Support merchants who start in Shopify too. After Shopify authenticates the install, show the verified shop and ask the merchant to sign in to Bigcapital, choose an authorized workspace and confirm the pair. Explain read access, covered history and how to disconnect. A declined install leaves other connections untouched.
3. **Set the first accounting date.** Show shop and workspace time zones and currencies. Ask when prior bookkeeping stopped. Warn about imports through another connector, CSVs, manual invoices and bank rules that already classify deposits as sales. Use a saved start date to block earlier postings even on later rescans.
4. **Preview orders.** Start with seven days. Allow up to 31 calendar days per manual run in the workspace time zone. Show scan progress, accessible history, last successful coverage and counts and amounts by currency. Distinguish orders updated during the window from payments collected in it. Show older-order refunds separately. A failed or incomplete scan must not replace a successful one.
5. **Map accounts.** Suggest existing eligible accounts. Require an active shared retail customer, sales income, shipping income if used, a dedicated bank-type Shopify Payments clearing account, branch when enabled, and a confirmed mapping for each observed tax. Show a sample posting and require confirmation that Bigcapital won't track stock for these sales. Recalculate pending rows after changes. Never remap posted documents.
6. **Review and approve.** Filter by Ready, Waiting, Needs review, Posted and Excluded. Search by order name or reference. The drawer shows the Shopify Admin link, payment evidence and dates, original and discounted amounts, tax per line, expected debits and credits, warnings, and prior links. Explain why a row is blocked and offer the relevant next action. Confirm **Post invoice and payment**. Show both native links and a Shopify badge on the invoice.
7. **Operate the connection.** Support retry, exclude with reason, restore, pause, resume, reauthorize and disconnect. Keep unresolved changes to posted orders visible across runs. Show last success, missing access and pending repairs. Later, a Payouts view explains which orders, refunds, fees and adjustments make up a deposit and which amounts remain in clearing.

In Shopify Admin, provide an embedded app home with authenticated pairing, setup, sync status, preview, exception details and connection controls. Share the review and mapping logic between surfaces. Require a verified Bigcapital user with native permissions before exposing books or approving any action. Shopify staff access alone must never grant accounting access. Check the complete embedded workflow against [App Store requirements](https://shopify.dev/docs/apps/launch/shopify-app-store/app-store-requirements) before submission.

## Installation and data access

### Distribution and prerequisites

- **Cloud first, as a working assumption.** Build an accounting app that reads existing orders. Shopify's separate marketplace sales channel program is for publishing products to another storefront. For unrelated merchants choose [public distribution](https://shopify.dev/docs/apps/launch/distribution), initially with [limited listing visibility](https://shopify.dev/docs/apps/launch/distribution/visibility). Anyone with the listing URL can still install. Plan for [the same review](https://shopify.dev/docs/apps/launch/app-store-review/review-process) as a searchable listing. Start on development stores. Wait for approval before installing this public app on live pilot stores.
- **Decide early.** [Distribution selection is permanent](https://shopify.dev/docs/apps/launch/distribution/select-distribution-method). Use separate development and production app registrations and secrets. A self-hosted deployment could use its own merchant-owned app and credentials for its own stores. Design and test that path separately. Never distribute the Cloud client secret. Confirm Bigcapital account prerequisites, transaction limits and billing eligibility with Shopify before submission. Assume no separate connector charge. Any app charges need an approved [Shopify billing path](https://shopify.dev/docs/apps/launch/shopify-app-store/app-store-requirements#bill-through-the-shopify-billing-api-or-managed-pricing).
- **Infrastructure.** Configure the Shopify app URL, approved redirects, scopes, webhook version and topics per environment. Provide HTTPS, a stable outbound IP for each API and worker region and failover, and enforce the [Shopify IP allowlist](https://shopify.dev/docs/apps/build/dev-dashboard/ip-allowlist). Verify rotation and failover in staging. Configure server-side client ID, secret, approved origins and listing URL through root environment configuration and deployment secrets. Reuse `SALES_CHANNELS_ENCRYPTION_KEY` with a versioned envelope. Expose only the public app identifier to App Bridge.
- **API contract.** Pin the GraphQL Admin API and webhooks to `2026-10`, the [stable version at planning time](https://shopify.dev/docs/api/usage/versioning). Reconfirm at implementation. Run query and webhook fixtures against the next version quarterly, check returned versions and assign an upgrade owner.

| Need | Requested access and fallback |
|---|---|
| Preview and reviewed sales | Request `read_orders` and the minimum [protected customer data access](https://shopify.dev/docs/apps/launch/protected-customer-data) for orders, transactions and refunds. Use level 1 as the design target. Omit buyer names, email, phone, addresses, payment details, raw receipts and free-form notes. Request no customer, catalog, inventory or write scopes. Verify fields against a non-Plus store. |
| Historical orders | By default, [order access](https://shopify.dev/docs/api/usage/access-scopes#orders-permissions) is limited by **creation time** to the last 60 days. Apply for `read_all_orders` alongside `read_orders` if the merchant needs older orders, late captures or refunds. Verify the grant per installation. Until then, show a permanent coverage warning and require statement comparison for older activity. |
| Shopify Payments settlement | When enabled, test `read_shopify_payments_payouts` plus the minimum [account access](https://shopify.dev/docs/api/admin-graphql/2026-10/objects/ShopifyPaymentsAccount) needed by the query, starting with `read_shopify_payments_accounts`. Verify [payout visibility](https://shopify.dev/docs/api/admin-graphql/2026-10/objects/ShopifyPaymentsPayout) including `view_payouts`. Obtain new consent before expanding access. Offer manual settlement if unavailable. |

### Authentication and tenant binding

1. Use Shopify-managed installation from Shopify's own surface. Never ask for a typed shop domain or a pasted access token. Authenticate immediately on install and reinstall. In the embedded UI, use [App Bridge ID tokens and server-side token exchange](https://shopify.dev/docs/apps/build/authentication-authorization/implement-token-exchange?lang=node). Validate signature, audience, issuer, destination and lifetime with Shopify's supported library. Derive the API host only from the validated Shopify context.
2. Verify shop GID, canonical domain, currency, time zone, current installation and scopes using GraphQL. Use [online access](https://shopify.dev/docs/apps/build/authentication-authorization/access-tokens) for Shopify staff interactions. For background work obtain an [expiring offline token](https://shopify.dev/docs/apps/build/security/credentials-and-data/use-expiring-offline-access-tokens). Serialize acquisition and refresh per app and shop. Reuse a valid grant on reopen. Atomically replace both encrypted tokens and expiries, guard against stale refreshes, renew idle grants before expiry and require reconnection on revocation. Token rotation alone should not invalidate reviews.
3. Pair the verified installation with a Bigcapital session using a short-lived single-use server record. Bind both sessions, intended shop, authenticated user, workspace, settings version and expiry. Support a Shopify-first flow with no preselected tenant. Require explicit confirmation in Bigcapital and validate the initiating Shopify session. Use a top-level login handoff where necessary, an allowlisted return path and no dependency on third-party cookies. Keep grants out of URLs, browser storage, logs and queue payloads. Expire abandoned pairing data.
4. Reserve one active owner per app and shop in the system DB. Enforce one Shopify store per tenant. Complete tenant setup and then activate routing. Reconcile interrupted setup before allowing reads or posting. A second workspace cannot claim an active shop. Reconnect only to the same immutable shop ID, even if its domain changes. A transfer requires verified unlinking and an explicit bookkeeping cutoff.
5. Pause blocks scans and approvals. Continue processing lifecycle and privacy events. On disconnect or uninstall disable routing, invalidate pending work, stop refresh and remove credentials. Explain how to remove the installation in Shopify if still present. Check installation generation and event timing on late callbacks so an old uninstall cannot disable a new installation.

### Privacy and removal

Implement [mandatory compliance webhooks](https://shopify.dev/docs/apps/build/compliance/privacy-law-compliance) before distribution. Verify even when disconnected. Handle `customers/data_request` via a secure response to the merchant, `customers/redact` via order/customer lookup and deletion, and `shop/redact` via a shop-wide purge. Acknowledge valid requests promptly and track completion within 30 days. Shopify normally sends shop redaction 48 hours after uninstall. Start the deletion deadline at uninstall and recover missed events.

Before live posting, have privacy and accounting owners classify snapshots, identifiers, claims, logs, backups, exports and native documents. Delete Shopify merchant data within 30 days of uninstall unless applicable law changes the obligation. Document any permitted accounting retention and its expiry. Avoid writing buyer data into native descriptions. Do not assume permanent WooCommerce-style duplicate records or hashed Shopify IDs can be kept after erasure. If history has been purged, require a new cutoff and comparison with existing books before allowing overlapping imports. Test removal, backup restoration and reinstall together.

## Import and recovery

### Read a complete order

- **Historical preview.** Convert the selected local dates to a half-open UTC interval using the workspace time zone. Query accessible [orders](https://shopify.dev/docs/api/admin-graphql/2026-10/queries/orders) updated from the start of that interval **through the start of the scan**. Filter captures and refunds to the selected dates locally. This finds a Monday payment even if the order was last edited on Tuesday. Partition large candidate sets and follow up on changes during the scan. Apply the saved cutoff to new sales while surfacing older-order refunds for review.
- **Incremental refresh.** Query by `updated_at` sorted by `UPDATED_AT` with a fixed upper bound. Use cursor pagination, overlap successive runs and deduplicate by shop and order GID. A change window controls discovery only. Apply eligibility using the actual collection date and saved cutoff. Keep a separate checkpoint for scheduled scans. Manual previews never advance it.
- Fetch IDs and update times first, then hydrate [order detail](https://shopify.dev/docs/api/admin-graphql/2026-10/objects/Order) in bounded batches. Read status, source, test and edit flags, cancellation, returns, amounts, currency pairs, discounts, taxes, line items, shipping, payment transactions and refund evidence. Page every connection, including nested refund transactions. Check `transactionsCount` and its precision against the returned array. Treat capped or unverifiable lists as incomplete. For initial refund detection, even one refund blocks new sale posting. Recheck `updatedAt` during multi-page reads and retry changed orders.
- Keep a minimal normalized snapshot with schema version, IDs as opaque strings, dates, evidence, line totals, source revision, financial fingerprint and structured review reasons. Store decimal strings until exact native conversion. Never persist full webhook or GraphQL responses. Normalize ordering by immutable ID so equivalent results produce the same fingerprint. A shipping-status change warrants a fresh approval only if relevant to the selected policy.
- Start with batches of up to 500 candidate orders per background job. Partition larger scans and publish a completed run atomically. Keep earlier successful results on failure and surface incomplete rows as blocked. Preserve exclusions, links and unresolved exceptions outside the latest preview. For larger stores, benchmark [GraphQL bulk queries](https://shopify.dev/docs/apps/build/apis/graphql-admin/bulk-operations/queries) for historical reads, followed by an overlapping incremental scan.
- Respect [query cost and restore rate](https://shopify.dev/docs/apps/build/apis/graphql-admin/rate-limits) per shop. Handle throttling, timeouts, 429 and 5xx with bounded retries and jitter. Inspect GraphQL errors even on HTTP 200. Retry transient failures, show missing access separately and never interpret redacted fields as zero. Save checkpoints only after durable ingestion. Report coverage as limited if old orders are inaccessible, even when the run succeeds.

### Receive changes and repair gaps

Use app-managed [webhook subscriptions](https://shopify.dev/docs/apps/build/webhooks/subscribe). Start with `app/uninstalled`, `app/scopes_update`, shop changes and compliance. For automatic refresh add [order topics](https://shopify.dev/docs/api/admin-graphql/2026-10/enums/WebhookSubscriptionTopic) for creation, payment, edits, updates, cancellation and deletion, plus `order_transactions/create` and `refunds/create`. Limit [delivery fields](https://shopify.dev/docs/apps/build/webhooks/delivery-structure) to routing, resource IDs and change timestamps where supported.

1. Use dedicated ingress routes with Nest's existing raw body support. [Verify the raw-body HMAC](https://shopify.dev/docs/apps/build/webhooks/verify-deliveries) before parsing or case conversion. Return 401 on an invalid signature. Treat headers as routing hints. Check the verified installation and any shop ID in the payload. Re-fetch order data using that shop's own grant. Never accept a tenant ID from the webhook.
2. Durably save minimal event metadata using the app and `X-Shopify-Webhook-Id` for idempotency. Use `X-Shopify-Event-Id` to correlate related deliveries. Acknowledge within [five seconds](https://shopify.dev/docs/apps/build/webhooks/troubleshoot) after persistence. Return a retryable error if persistence fails. A dispatcher requeues stranded events so Redis downtime cannot lose accepted work.
3. In BullMQ, resolve the system owner, initialize isolated tenant context and recheck installation generation, status and scopes. Coalesce changes per order. Reread current state and reject stale writes. Preserve a deletion or inaccessible-parent exception when the source cannot be fetched. A worker may stage data only.
4. As an initial target, poll every 15 minutes with an overlap and run a nightly repair over recent changes and outstanding payments or refunds. Recheck posted orders in rotating accessible batches. Show last successful coverage, missing permissions, retry status and unresolved older orders. A recent refund on an inaccessible old order may be invisible even to a successful scan. Reconcile the statement separately and avoid promising complete history.

## Accounting contract

### Eligibility and expected action

| Evidence | Result |
|---|---|
| Confirmed online source, positive total, paid status, one successful Shopify Payments `SALE` or `CAPTURE` for the full amount, zero outstanding, no refund or conflicting tender | Ready after all checks below. A parent authorization can accompany a capture. Count only the captured money. |
| Pending, authorized only or still processing | Waiting. Refresh and require a successful collection. |
| Partial or multiple captures, manual mark-paid, split tender, COD, PayPal, POS, gift cards sold or redeemed, store credit, zero total, tips, duties or additional fees | Needs review with the exact reason. Show the money and evidence without posting. |
| Test, cancelled, voided, edited, returned, refunded, unknown tax liability, unsupported currency, ambiguous source, missing data or duplicate candidate | Block posting. Keep test orders isolated from production. Allow explicit exclusion where appropriate. |
| Already posted, later edited, cancelled or refunded, or native document changed or deleted | Retain original links and claim while permitted. Show an unresolved review item. Never recreate or silently change the sale. |

**Payment proof.** Use [OrderTransaction](https://shopify.dev/docs/api/admin-graphql/2026-10/objects/OrderTransaction) ID, kind, status, gateway, manual/test flags, parent, amount and `processedAt`. Confirm supported gateway values against sanitized examples from a non-Plus store. Avoid raw receipt parsing and Plus-only fields. Require the collected amount to equal the original unchanged order total, current total and amount received. Use the workspace-local capture date for both documents only when that matches the merchant's policy. Hold missing dates and closed periods.

**Amounts and discounts.** Use `shopMoney` for posting. Require shop, presentment, payment and workspace currencies to agree in the pilot. Use [line price after all discounts before taxes](https://shopify.dev/docs/api/admin-graphql/2026-10/objects/LineItem#field-LineItem.fields.priceAfterAllDiscountsBeforeTaxesSet) on unmodified lines. Cross-check allocations including order-wide coupons. Use [discounted shipping](https://shopify.dev/docs/api/admin-graphql/2026-10/objects/ShippingLine) and remove included shipping tax once when `taxesIncluded` is true. Record net amounts without a second discount. Require the recomputed line and shipping totals plus tax to match Shopify exactly.

**Tax and precision.** A [Shopify tax line](https://shopify.dev/docs/api/admin-graphql/2026-10/objects/TaxLine) lacks the Woo numeric rate ID. Generate a shop-scoped key from the source, title, normalized rate, liability and available jurisdiction evidence. Show readable labels. Require explicit confirmation of a unique active non-compound native rate at the same percentage. Hold channel-remitted or unknown liability, indistinguishable jurisdictions, compound tax and multiple taxes on one line. Verify zero-rated versus exempt treatment with the accountant. Use exact decimal arithmetic, currency precision, the native three-place ledger and five-place unit rate. Block any non-reproducible line, tax, allocation or total. Never add a balancing adjustment.

### Commit one reviewed sale

1. Check preferences management and native invoice and payment creation permissions. Require positive confirmation and the exact preview revision. Read the current order, all required transactions and refund state from Shopify before starting the tenant transaction. Reject stale evidence and return a refreshed review. No network calls inside the database lock.
2. Lock the channel then the record. Recheck ownership, connection generation, settings version, revision, exclusion, date locks, mappings, customer, branch, feature access, currency and duplicate references against invoices, receipts and payments. Use native subscription enforcement. A retry after a successful commit returns existing links. Concurrent approvals for a payment cannot both win.
3. Create one delivered invoice without stock items and apply one gross Payment Received to the mapped clearing account. Suppress customer notifications on both. Persist the audit actor, time, posting fingerprint, stable payment claim and native links in that same transaction. Verify zero receivable, allocation, account and rate totals, and balanced cash and accrual entries before commit. Any failure rolls everything back. Recheck later source changes through the review queue.
4. On applicable Cloud plans the [usage subscriber](https://github.com/bigcapitalhq/bigcapital/blob/54b1d92cc4cb366f7ec8423fdbe1239278cb61d6/packages/server/src/modules/Subscription/subscribers/TrackFinancialTransactions.ts) meters the invoice and payment separately. Display that impact before approval. Test the one-unit-remaining case and verify previews, rejected approvals and replay consume zero additional units.

### Worked acceptance fixture

A USD shop sells two non-stock units at $50 each, applies a $10 coupon and adds $10 taxable shipping. A single merchant-remitted 10% tax adds $9 on the goods and $1 on shipping. The customer pays **$110**. Later, one discounted unit is refunded for **$49.50** including $4.50 tax. The statement shows a **$3.50** fee and a **$57** bank payout. Assume no opening balance or other activity. These are test inputs for a merchant using collection-date recognition.

| Stage | Debit | Credit | Clearing balance |
|---|---|---|---:|
| Invoice | Accounts receivable 110.00 | Sales 90.00, shipping income 10.00, tax payable 10.00 | 0.00 |
| Payment | Shopify clearing 110.00 | Accounts receivable 110.00 | 110.00 |
| Credit note | Sales returns 45.00, tax payable 4.50 | Accounts receivable 49.50 | 110.00 |
| Successful refund payment | Accounts receivable 49.50 | Shopify clearing 49.50 | 60.50 |
| Processor fee | Processing expense 3.50 | Shopify clearing 3.50 | 57.00 |
| Confirmed bank transfer | Operating bank 57.00 | Shopify clearing 57.00 | 0.00 |

The pilot creates the first two rows only. For the full fixture, assert zero receivable, $55 revenue net of returns including shipping, $5.50 remaining tax payable and exactly one matched deposit. Repeat with the refund in a later period. Verify both reporting bases on their respective dates.

**Payout in transit.** If Shopify has sent $57 and the bank has yet to credit it, the statement closes at $0 and Bigcapital clearing still holds $57. Show the $57 as an identified transfer in transit. Record the final transfer on confirmed bank receipt and remove that difference exactly once.

### Refunds and settlements

- **Credits.** A [Refund](https://shopify.dev/docs/api/admin-graphql/2026-10/objects/Refund) can exist without a successful return of money. Stage a credit by refund GID and separate cash movements by successful refund transaction GID. Link to the original posting, allocate net lines, shipping, discounts and tax at original rates and cap cumulative quantities, tax and money. Require separate permission and approval. Hold pending, failed, manual, store-credit, unmatched and excess cases. Never trigger a Shopify refund.
- **Native prerequisite.** Review `CreditNoteAccrualGL` and `RefundCreditNoteCashGL`. Their current entry builders do not expose an explicit tax reversal per rate. Prove or implement it in the native services and tax liability report first. Validate the refund withdrawal account and remaining credit under lock. Keep taxable credits blocked until those tests pass. A financial refund alone never moves stock.
- **Payouts.** Page [payouts](https://shopify.dev/docs/api/admin-graphql/2026-10/objects/ShopifyPaymentsPayout) and [balance transactions](https://shopify.dev/docs/api/admin-graphql/2026-10/objects/ShopifyPaymentsBalanceTransaction) independently. Link payout ID to immutable balance movement IDs and source transaction IDs where available. Preserve large numeric IDs losslessly. Compare the balance export with linked gross payments, refunds, fees and supported adjustments per currency. Avoid counting the payout movement itself among its components or expensing a fee twice. Record actual fees through the native expense path. Keep disputes, reserves, negative payouts, FX, unmatched amounts and failed transfers in review.
- **Bank match.** Reconcile opening clearing plus collections, less refunds and fees, plus signed adjustments, less confirmed transfers. Closing clearing must equal the statement balance plus identified payouts in transit. Require an exact match between the payout and bank amount at currency precision before using native transfer and matching commands. Check for pre-existing transfers and matches first. Only match an eligible unreconciled bank entry once. If the bank feed arrives first, keep it pending. A payout must never create new revenue.

## Implementation map

### Shared code and provider boundaries

| Area | Work |
|---|---|
| [SalesChannels server module](https://github.com/bigcapitalhq/bigcapital/tree/12ad3a9c7d64d3587516813e0cc723bed1bbeebe/packages/server/src/modules/SalesChannels) | Extract a typed provider registry from `SalesChannels.service.ts` and `WooOrderPreview.ts`. Keep a common snapshot, validation, register, revisions, exclusion, duplicate checks, claims and posting workflow. Each adapter supplies capabilities, identity, access probe, scan, order reread, normalization, payment evidence, tax keys, display name and Admin link. Keep the two authorization flows separate. |
| Shopify adapter | Add `providers/shopify` with a versioned GraphQL client and query documents, token storage and refresh, order mapper, transaction classifier and webhook handlers. Add an isolated embedded entry point and Shopify CLI configuration under a proposed `packages/shopify-app`. Nest owns tenant access, tokens and accounting. Do not load the entire Bigcapital SPA in an iframe. |
| Posting and mapping | Reuse `ChannelMoney.ts`, `ChannelMappings.service.ts`, `ChannelPayments.ts` and `ChannelPosting.service.ts`. Make numeric Woo tax IDs, COD fallback references and required fee income provider-specific. Distinguish customer surcharges from processor expense. Version shared snapshots and accept existing Woo payloads without recomputing their hashes. |
| [Bigcapital webapp](https://github.com/bigcapitalhq/bigcapital/tree/12ad3a9c7d64d3587516813e0cc723bed1bbeebe/packages/webapp/src/containers/Sales/SalesChannels) | Extend `SalesChannelsPage`, `ConnectionDialogs`, `MappingsDialog` and `OrderRegister`. Split `hooks/query/sales-channels` by provider where contracts differ. Key editor state, caches and invalidations by workspace, provider, connection and run. Use `salesChannelProvider` in `InvoiceCustomerName`. Preserve Shopify's existing `#` prefix and generate links only for verified stores. Support English, Arabic RTL, keyboard use and accessible error messages. |
| Workers and HTTP | Follow `BankingPlaid/jobs/PlaidFetchTransactionsJob.ts` for isolated CLS and tenant resolution. Use separate guards for Bigcapital sessions, Shopify ID tokens and signed deliveries. Bypass `SerializeInterceptor` on Shopify-native ingress with `@SkipSerialize()`. Rate-limit authentication, enforce request-size limits and redact secrets and buyer information. |

### Persistence and identity

Use additive Knex schema migrations in the correct system or tenant tree. Use Objection models for all new and refactored reads and writes with `Model.query(trx)` where applicable. Cover both fresh and existing workspaces. Never edit applied WooCommerce migrations.

| Location | Data and constraints |
|---|---|
| System · proposed `shopify_installations` | Unique app identity and shop GID, canonical domain lookup, installation ID, tenant/channel routing, lifecycle state, generation, timestamps, grant summary and purge deadline. Keep only routing data needed for permitted operations. Stage inactive rows until both databases agree. |
| System · proposed `shopify_deliveries` | Deduplicate app and delivery ID, store topic, routing key, minimal resource IDs, receipt time, attempt count, next retry and outcome. Separate restricted privacy work from ordinary sync and purge on schedule. |
| Tenant · [existing channel and record tables](https://github.com/bigcapitalhq/bigcapital/blob/12ad3a9c7d64d3587516813e0cc723bed1bbeebe/packages/server/src/database/tenant/migrations/20261219120000_create_sales_channels.ts) | Keep unique `provider` and `(channel_id, order_id)`. Add immutable external shop identity, installation generation, cutoff and versioned encrypted credentials bound to tenant, provider and shop. Keep token version separate from mapping version. Preserve Woo encryption context, references, numeric order IDs, snapshots, claims and links. |
| Tenant · records and runs | Check the current 64-character order column and native reference widths. Widen additively or use an indexed digest plus full opaque ID, rejecting mismatches. Enforce a unique payment claim derived from provider, immutable shop and transaction GID. Display human references separately. Add run status, window, cursor, watermark, counts, failures, staged records and exception history. Index by channel, status and change time. |
| Tenant · subsequent financial events | Store credits, refund transactions, balance movements and payouts under unique channel, event type and source ID. Keep original record, amount, currency, evidence, revision, disposition, approval and native links. Record payout membership separately to prevent allocating a movement twice. |

The same visible number in two stores is normal. A payment repeated on two orders in one shop is a conflict. Also check native references and offer manual exclusion for prior bookkeeping. A new provider key cannot identify every duplicate imported by a different system.

### API surface

Keep existing `/sales-channels/woocommerce` contracts intact. The proposed paths below omit the global `/api` prefix. Use strongly typed endpoints and server-side provider selection. All authenticated record lookups include the tenant, provider and channel.

| Proposed operation | Contract |
|---|---|
| `GET /sales-channels` and `GET /sales-channels/shopify` | Provider summaries and authorized detail with capabilities, configuration readiness, health, coverage, mapping version and permissions. Never return credentials. |
| Shopify `POST /pair`, `POST /pair/check` and `POST /connect` under `/sales-channels/shopify` | Start or complete a short-lived account link under Bigcapital authentication. Embedded session exchange uses a separate Shopify-authenticated route. Deny expired, replayed, stale or cross-workspace attempts. |
| `PUT /sales-channels/shopify/mappings` and `POST /sales-channels/shopify/status` | Validate settings and expected version. Re-evaluate affected rows. Revoke outstanding approvals on pause, disconnect or mapping change. |
| `POST /sales-channels/shopify/preview` and `GET /sales-channels/shopify/runs/:id` | The pilot returns the updated channel synchronously. Move to an idempotent bounded run with a 202 response, run ID, progress, coverage and errors. |
| `GET /sales-channels/shopify/records` and `POST /sales-channels/shopify/records/:id/action` | Cursor-based register with filters and totals. Post, exclude or restore against a revision. Return existing links on replay, 403 for insufficient access and 409 with a safe recovery action for stale data. |
| `POST /sales-channels/shopify/webhooks` and `POST /sales-channels/shopify/compliance` | The pilot accepts signed `POST /sales-channels/shopify/webhooks/uninstalled` events. Add durable intake for order and privacy events. No tenant header or financial action. |
| Later · refunds and payouts | Separate preview and versioned approval endpoints with native credit, refund, expense, transfer and match permissions. Return discrepancies and source-to-document links. |

Use camelCase DTOs with OpenAPI decorators and validation, snake_case on the Bigcapital wire, `pnpm run generate:sdk-types` for every schema change and `useApiFetcher({ enableCamelCaseTransform: true })` in the webapp. Keep generated SDK files reproducible. Add short TSDoc comments to methods and utilities.

## Delivery plan

**Estimate for two engineers, shared QA, operations support and an accountant.** Allow **7–10 engineering weeks to a pilot-ready build** and **12–18 weeks total to the reconciled release** once the WooCommerce foundation is available. These are elapsed planning ranges. They exclude waiting for Shopify reviews, production access, merchant availability, major tax engine redesign and extra gateways. Re-estimate after the first week using actual eligibility and transaction volume.

| Phase | Time | Owner and exit criterion |
|---|---:|---|
| 0 · Validate the fit | 1 week | Product, accounting and engineering validate one anonymized close, select pilot merchants, check distribution and billing, and prove the exact GraphQL fields, gateway identification, tax liability and required scopes on a development store. |
| 1 · Share the Woo foundation | 1–2 weeks | Server and webapp introduce the provider contract, model access, compatibility tests and channel switcher. Existing Woo connections, manual and approved authentication, COD, postings and migrations pass unchanged. |
| 2 · Install and remove | 2–3 weeks | Platform and server ship the embedded app, pairing, tenant routing, token rotation, IP allowlist, lifecycle events and tested privacy workflows. Webapp builds setup and access states in parallel. |
| 3 · Preview | 2 weeks | Server and webapp deliver resilient scans, mappings, register and eligibility reasons. Repeated historical imports agree with a sanitized export or explain every difference. No financial writes. |
| 4 · Approve sales | 1–2 weeks | Accounting and QA pass the first demonstration, concurrency, ledger, rollback and usage tests. Prepare reviewer access, screencast, listing, privacy policy, support and installation guide. Submit the pilot feature set for review. |
| 5 · Refresh and refund | 2–3 weeks | Implement signed order events and repair scans. Prove native tax reversals, then ship reviewed credits and separate returned payments. Validate a delayed partial refund and a failed refund. |
| 6 · Close payouts | 2–3 weeks | Verify access and build the statement view, movement links, fee expense, transfer and bank match. Reconcile a full cycle including prior balance, in-transit funds and an existing bank entry. |
| 7 · Release | 1–2 weeks | Operations and QA run recovery, redaction, coexistence, load and rollback exercises. Accountants compare at least one complete pilot settlement cycle to the books. Update scope approval, review materials and support documentation before broader rollout. |

**First implementation sequence.** In parallel, produce the sanitized order-to-deposit fixture, a read-only development-store query proof and a WooCommerce compatibility suite. Once the foundation lands, split the work into reviewable changes for provider extraction, installation and privacy, read-only import, mapping and preview UI, approved posting, automated refresh, native credit fixes, refund workflow, then settlement. Keep native accounting corrections independently testable.

## Release checks

| Exercise | Required result |
|---|---|
| Two providers, two tenants, identical order labels, switched workspace, permission revoked during setup | No cross-tenant access, stale data or misrouted actions. Woo references, auth, claims and currency behavior remain intact. |
| Invalid or expired ID token, replayed link, simultaneous refresh, revoked grant, spoofed webhook, reinstall with late uninstall | No unauthorized attachment or document, no secret exposure, no stale generation applied. Verify compliance deliveries even when paused. |
| 60-day boundary, Monday payment updated Tuesday, late old refund, equal timestamps, nested pagination, mid-scan edit, GraphQL partial error, throttling, lost webhook or worker crash | Recover without skipping eligible rows. Keep the last good preview. Surface coverage gaps and actionable exceptions. |
| Inclusive and exclusive tax, taxable shipping, free shipping, coupons, mixed tax, JPY, USD, LYD, DST and a locked period | Exact per-line, per-rate and per-account results on both bases or an explained block. Test the Woo invoice tax precision migration on upgrade. |
| Authorization then capture, manual payment, unsupported gateway, changed mapping, concurrent approval, native deletion, failed ledger or allowance check | One valid document pair at most and no partial writes, buyer messages or unintended stock movements. No charge on retries. |
| Two partial credits, refund without money movement, duplicate fee, one payout spanning orders, unmatched deposit and later failure | Original sale remains traceable. No excess credit, doubled fee, duplicated income or double match. Every remaining balance is explained. |

**Verification during implementation.** Use `nvm use` for Node 22 and `pnpm run build:server` before `pnpm run system:migrate:latest` and `pnpm run tenants:migrate:latest` on disposable databases. Test upgrades and clean installs. Extend `packages/server/test/sales-channels.e2e-spec.ts` and `e2e/sales-channels.spec.ts`, add adapter unit and schema contract tests, run server unit and e2e suites, typecheck, lint and Playwright with `data-testId`. Exercise a development shop and HTTPS callback using test data. Keep test-mode posting confined to isolated fixtures and disposable books. Use consented, read-only comparisons before live approvals.

**Rollout and observability.** Default Shopify posting off. Enable preview, sales, refund and settlement actions independently per workspace. Track last successful coverage, oldest event, failed refreshes, throttling, retries, blocked count and value by reason and currency, duplicate attempts, unmatched clearing amounts and privacy deadlines. Log internal IDs only. Alert after two missed scheduled intervals or any unreconciled posting failure. Proposed targets include 95% of healthy-store changes staged within 30 minutes, no duplicate documents, unexplained differences, tenant leaks or buyer notifications. Benchmark a partitioned 10,000-order import without delaying a second tenant.

**Rollback.** Disable the affected write path, cancel queued work by generation, preserve required privacy handling and keep safe review available. Reconcile affected records and native documents. Correct posted mistakes through approved credits or reversals respecting locked periods. Never delete financial history as a deployment rollback. Rebuild the affected preview and verify balances before resuming.

**After release.** Prioritize the largest blocked amounts. For inventory, map immutable variant IDs to items and locations to warehouses, validate opening counts, batches and negative-stock policy, and prove a return restores original cost only on confirmed restock. Treat any stock publishing as a new opt-in requiring write access. For COD and other gateways, prove collection separately from fulfillment. For multiple shops, replace provider-only uniqueness with per-shop uniqueness and revise routing, URLs and caches. For automatic posting, require explicit permission delegation, time limits, per-store caps, exception handling and an immediate stop control.
