# Sales Channels for Bigcapital · WooCommerce first

**Pilot setup and product roadmap · 24 December 2026**

## Using the pilot

The WooCommerce connector is covered by the [Bigcapital Enterprise License](../LICENSE.enterprise). Self-hosted servers require an active license. Cloud deployments use the existing Enterprise access policy. The workspace feature is `woocommerce`. Access checks apply to setup, the authorization callback, incoming notifications, syncing and posting. Losing access leaves stored connections and posted invoices and payments intact.

Bigcapital can connect one WooCommerce store per organization, sync orders and refunds, and post one approved sale at a time. The operator must be able to change preferences. Posting also requires permission to create invoices and payments received. Posting a sale with refunds and confirming a manual return also require permission to create and refund credit notes. Background jobs can record refunds on approved sales. They never approve the original sale.

### Install for production

1. Generate a dedicated key with `openssl rand -base64 32`. Set `SALES_CHANNELS_ENCRYPTION_KEY` in the server's secret store or the root `.env`. Keep it private, backed up and identical across replicas. Losing it requires reconnecting the store. Without a valid key the page shows setup instructions and connections are disabled.
2. With Node 22 and dependencies installed, run `pnpm run build:server` and then `pnpm run tenants:migrate:latest` for existing organizations. Deploy the new webapp and restart the server. New tenants receive the tables during onboarding.
3. Set `BASE_URL` to the HTTPS address people use to open Bigcapital. By default, WooCommerce posts credentials to `${BASE_URL}/api/sales-channels/woocommerce/authorize/callback`. If your API uses a different address, set `WOOCOMMERCE_AUTH_CALLBACK_URL` to the full HTTPS endpoint. Forward that POST and the webhook POSTs at `/api/sales-channels/woocommerce/webhooks/:route` directly to the server without redirects or a sign-in challenge. The webhook URL defaults to the same API prefix as the callback. To override it, set `WOOCOMMERCE_WEBHOOK_URL` to the full HTTPS webhook base without the final route identifier. Preserve request bytes, content types and `X-WC-Webhook-*` headers. Keep request bodies out of proxy and tracing logs. Each API replica needs access to the same Redis service and encryption key.
4. Enable pretty permalinks in WordPress for the standard WooCommerce approval URL. The store must serve the [orders](https://developer.woocommerce.com/docs/apis/rest-api/v3/orders/) and [global refunds](https://developer.woocommerce.com/docs/apis/rest-api/v3/refunds/) endpoints with WordPress pagination headers. Instant updates also require the [webhooks API](https://developer.woocommerce.com/docs/apis/rest-api/v3/webhooks/). Use its final public HTTPS URL, including any WordPress subdirectory. Redirects and private network addresses are rejected.

### Connect a store

1. Open **Sales → Sales channels → Connect WooCommerce**. Enter the store URL, optionally edit the display name and choose **Continue to WooCommerce**.
2. Sign in to the store with an account that can read orders and manage webhooks. Confirm the store address and choose **Approve** for **Read/Write** access. WooCommerce grants broad API permissions. Bigcapital uses write access to create and remove its order webhooks. If you enable stock sync, the account must also be able to read and update products. **Deny** leaves the current connection unchanged.
3. Return in the same tab and workspace. Bigcapital checks order and refund access, then tries to install **Order created** and **Order updated** webhooks and verify both setup pings. A new connection can sync on schedule if WooCommerce rejects webhook setup or cannot deliver the pings. A failed attempt to replace existing webhooks leaves the original connection intact. Start again if the ten-minute approval expires.

The [WooCommerce application authentication endpoint](https://developer.woocommerce.com/docs/apis/rest-api/authentication/) sends the generated API credentials directly to the server. The merchant never copies keys. Redis holds the encrypted pair until the initiating administrator finishes or the request expires. Bigcapital encrypts the saved credentials and webhook secret and signs API requests using OAuth 1.0a. The store server must preserve the `Authorization` header.

**Existing connections** keep working. Select **Reconnect store** to approve webhooks for the same URL. Bigcapital attempts to remove previous subscriptions after a successful replacement or disconnect. Revoke unused keys under **WooCommerce → Settings → Advanced → REST API** and check **Advanced → Webhooks** for old Bigcapital subscriptions if cleanup could not reach the store.

### Transaction start date and order sync

Open the store’s three-dot menu and select **Connector Preferences → Transaction Start Date**. Choose the first day to import and save. Bigcapital uses midnight in the organization's timezone and includes the selected day. The order date is the payment date, or the creation date while payment is pending.

New connections start on the previous calendar day. Existing stores keep their saved progress. If the date is blank, the initial scan covers the preceding 24 hours. Choosing an earlier date loads older transactions. Moving it forward keeps existing orders, posting links and exclusions, and Bigcapital continues to follow refunds on those orders.

Bigcapital starts a sync when you connect, resume, or save a different start date for an active store. Select **Sync Orders** to rescan from the saved date through the present in one click. A store without a saved date checks the last 24 hours and any missed changes. Larger imports continue in the background. You still review and approve each original invoice and payment. Once approved, a sale is eligible for automatic refund sync.

- **Webhooks** trigger a fresh read of the affected order after Bigcapital verifies the signature and subscription. This also picks up refunds reported on the order.
- **Every 15 minutes** the server checks modified orders and newly created refunds, including refunds on older orders. This works with or without webhooks. The BullMQ schedule runs at minutes 00, 15, 30 and 45 of each hour using the server's existing Redis queue. Keep the API worker and Redis running.
- **Recovery** starts from the last successfully scanned boundary with up to a one-minute overlap. The worker scans up to 31 days at a time, automatically shortening busy intervals to stay within the limits of 500 orders, 500 refunds and 20 additional parent orders. It yields after eight intervals and resumes in the background. Failed reads retry without advancing past missing data. Paused and disconnected stores skip background reads.
- **Sales channels** shows the last sync time and whether webhooks are enabled. The visible page refreshes the saved register every 30 seconds when no dialog or action is active. Opening the page or clicking **Refresh** reads Bigcapital's saved data.

### Optional stock sync

Open the store’s three-dot menu and choose **Connector Preferences → Sync stock quantities → Save**. The switch starts off for new and existing connections. It works with the same WooCommerce approval and Redis worker in development and production.

**Check the opening quantities first.** Enabling the switch sends current Bigcapital stock to WooCommerce, replacing the store’s quantity for each match. Bigcapital uses the total quantity on hand across warehouses, rounded down to whole units with a minimum of zero.

- Bigcapital first matches an active, sellable inventory item’s **Item code** to an exact WooCommerce SKU. Enable stock management on the simple product or individual variation. Variations that share parent stock are skipped.
- If either side lacks a SKU, Bigcapital can match a unique **Item name** to the full WooCommerce product or variation name. It ignores capitalization and surrounding spaces. It skips partial matches, ambiguous names, conflicting SKUs and products whose SKU belongs to another item. If a search returns more than 500 candidates, use a unique SKU.
- A committed purchase, sale, adjustment or reversal queues a fresh check. The worker sends the latest quantity, so repeated events do not add or subtract units twice. The 15-minute scan picks up missed changes and retries failed updates. Unmatched items are checked again daily or when their local name, code or balance changes. Renaming an item matched by SKU leaves the published quantity alone.
- WooCommerce orders and refunds never change Bigcapital inventory. A scheduled check leaves a WooCommerce-only stock change alone until the next local balance change or a fresh opt-in. Keep Bigcapital quantities current to avoid overwriting stock sold through the store.
- Turning the switch off stops stock updates and leaves order and refund sync running. Pausing the connection suspends both. You can change the switch while paused. Disconnecting clears the stock preference. Disabling sync does not reverse quantities already sent.

### Optional local WordPress development

For a self-hosted Bigcapital checkout and a Docker WordPress test store on the same computer, leave the WooCommerce variables blank. Use the usual development database migrations, `pnpm run dev:server` and `pnpm run dev:webapp`. The API listens on port 3000 and the webapp on port 4000.

1. With the WordPress container running, run [`./bin/woocommerce-dev/start.sh`](../bin/woocommerce-dev/start.sh) once. It defaults to `wordpress-5050-wordpress-1`. For a different installation, pass the WordPress container name, API port and Docker network in that order. The helper uses Docker, OpenSSL and the standard WordPress image layout.
2. Open [Sales channels](http://localhost:4000/sales-channels). **Connect WooCommerce** suggests `http://localhost:5050`. Use `http://wordpress` if that is the store's site address and the hostname resolves to loopback. **Reconnect store** keeps the saved address.
3. Choose **Continue to WooCommerce**, then **Approve**. WordPress sends the credentials, setup pings and signed notifications through `https://bc-woo-callback.test` on its private Docker network. The browser returns directly to the same local Bigcapital tab.

The HTTPS approval callback is needed when connecting or reconnecting. Once authorized, the scheduled worker can read the local store even while webhook delivery is unavailable. No additional environment variable or operating-system cron entry is needed.

The helper installs a WordPress must-use plugin for plain permalinks and pins a local certificate only for the approval and webhook routes. The relay publishes no host ports. Run `./bin/woocommerce-dev/start.sh --remove` to remove it, the plugin and the local certificate. To renew the one-year certificate, remove the helper and start it again. Supply the same container name if you used a custom one.

The server recognizes its development script or an explicit `NODE_ENV=development`. An empty or example `BASE_URL` defaults to `http://localhost:4000` in self-hosted development. With the loopback webapp, an empty `SALES_CHANNELS_ENCRYPTION_KEY` uses a separate key derived from the existing `APP_JWT_SECRET`. Changing that secret or switching keys requires reconnecting the test store. A configured dedicated key always takes precedence.

For other local WordPress origins, `WOOCOMMERCE_LOCAL_STORE_URLS` replaces the defaults with a comma-separated list of exact single-label HTTP origins. Requests use `127.0.0.1`, the original Host header, plain permalinks and [WooCommerce OAuth 1.0a](https://developer.woocommerce.com/docs/apis/rest-api/authentication/). Use test data only because the loopback HTTP connection is unencrypted. Cloud and production deployments ignore these development settings. A remote store needs a reachable HTTPS callback for approval. Only instant updates require a reachable webhook endpoint.

### Import a sale

1. [Connect the store](#connect-a-store) for the current organization. Its original URL stays associated with the organization to preserve order identity.
2. Review the synced orders or select **Sync Orders** to refresh the register. To include older sales, change the [transaction start date](#transaction-start-date-and-order-sync) in **Connector Preferences**. Manual and automatic updates merge into the same list.
3. Open the three-dot **Store settings** menu and select **Account mappings**. Choose an active shared customer, sales, shipping and fee income accounts, and a branch when enabled. Choose a bank clearing account for WooPayments or a cash or bank account for **Cash on delivery**. Use distinct accounts if you accept both methods. Map each observed store tax ID to an active non-compound rate with the same percentage. Confirm that the orders you will post are non-inventory sales.
4. Open a **Ready to post** order. Verify that you received the entire amount in one payment on the displayed date. Check the original order, the accounts and any prior bookkeeping. Then confirm **Post invoice and payment**. Bigcapital re-reads the order and records both documents in one transaction. The invoice uses net amounts after discounts. The gross payment goes to the account mapped to the payment method. The posting date uses the organization's timezone. The two documents open from the order details.
5. Check **Needs review** for changes, duplicate references and refund discrepancies. Record processor fees and bank payouts separately. A review warning never automatically reverses a sale or charges a buyer. Use **Exclude order** for sales already handled elsewhere. **Restore order** returns an exclusion to the review process.

WooPayments orders must be processing or completed and have a transaction ID. Cash on delivery orders must be completed. Both also accept a fully refunded order when all refunds reconcile to the original sale. Both methods require a paid date, the organization's base currency and amounts reproducible by the invoice engine. The connector cannot independently verify collection or detect every manual entry. Other gateways, FX, inventory and payouts require manual accounting. Pausing blocks new imports. Disconnecting removes the stored credentials and keeps the register and documents. Revoke the key in WooCommerce too.

### Partial and full refunds

To refresh older records, set **Transaction Start Date** on or before the original payment date and select **Sync Orders**. Use **View details** to check each refund and the amount left after refunds.

- **Before the sale is posted**, verify the original collection and choose **Post sale and refunds**. Bigcapital records the gross invoice and payment, each credit note and any confirmed return of funds together. If any part fails, none of those documents are saved.
- **After the sale is posted**, webhooks, the 15-minute job and **Sync Orders** apply new eligible refunds. The original approver must still be active with permission to change preferences and create and refund credit notes. A user with the required permissions can also select **Retry refund sync**. Each store refund ID can produce one credit and one payment. Repeated deliveries leave those documents in place.
- **For a confirmed gateway refund**, Bigcapital records a payment against the credit from the original payment account. For a [manual refund](https://woocommerce.com/document/woocommerce-refunds/), the credit stays open. After verifying the customer received the money, choose **Record returned payment** and enter the actual date. This only records the payment in Bigcapital. It never transfers money or requests a refund from WooCommerce.
- **For an incomplete refund**, check the source order. The connector uses original invoice accounts and taxes. A refund without item details can cover the entire remaining balance or part of one untaxed income category. Inconsistent dates, unmatched lines, excess amounts, changed credits or unexplained taxes require review. No refund moves inventory.

### Cash on delivery

Run **Sync Orders** again if an earlier sync showed the WooPayments restriction. Match the collected amount and date against the cash receipt or delivery records before approving the order. If the money has already been recorded, exclude the order. If collection is still pending, leave it unposted. When WooCommerce leaves the transaction ID blank, Bigcapital uses the channel ID and permanent order ID to generate a payment reference such as `WooCommerce 1 #123 COD`. The same reference is used for duplicate checks and retries. This does not change the WooCommerce order.

### Currency precision

The connector reads the currency on each order and uses Bigcapital's currency definitions. For example, JPY uses whole yen, USD uses two decimal places and LYD uses three. A single WooCommerce response can contain several currencies, so the connector requests enough digits for the entire catalog. Extra trailing zeros are harmless. Each row shows the order total and any refunds in the original currency, preserving extra digits for review.

Run **Sync Orders** again after upgrading to replace any amounts previously returned with only two decimals. The invoice tax migration widens the tax total to match the three decimal places available in invoice balances, payments and ledger entries. Until it is applied, only orders requiring a third decimal in the invoice tax total are held for that migration. An amount that exceeds the currency's precision or cannot be stored exactly in the ledger stays in **Needs review**. No currency conversion or rounding adjustment is performed.

## Roadmap and research

The sections below describe the broader proposal, including future phases. The related [Bigcapital request #647](https://github.com/bigcapitalhq/bigcapital/issues/647) asks for WooCommerce support but leaves the workflow open.

**Recommendation.** Add **Sales → Sales Channels**. Let a merchant connect WooCommerce, preview a period against their books, then approve eligible orders. Create one Bigcapital invoice and linked payment per paid order that meets the merchant’s revenue recognition policy. Keep a direct path from an order to its refunds and from a processor statement to the bank deposit. Restrict store writes to webhook management and optional stock updates. A WordPress plugin is unnecessary for this scope.

**Build first.** A merchant should be able to connect a test store, choose a start date, and answer three questions without changing their books. Which orders will post? How much will hit each account? Which orders need a decision?

[Market research](#what-other-products-do) · [Merchant experience](#merchant-experience) · [Posting rules](#posting-rules) · [Worked example](#worked-example) · [Implementation](#implementation) · [Delivery plan](#delivery-plan) · [Release tests](#release-tests)

## What other products do

These are documented behaviors of specific connectors. A feature in a marketplace extension does not establish what every integration with that accounting package supports. The comparison uses vendor documentation, without hands-on testing of paid products.

| Product and source | How it works | Decision for Bigcapital |
|---|---|---|
| [QuickBooks Online US · Intuit connector](https://quickbooks.intuit.com/learn-support/en-us/help-article/manage-integrations/connect-manage-woocommerce-transactions-quickbooks-online/L6wq80T4b_US_en_US) | Approve the store, select order statuses and up to one year of history. Import invoices with linked payments or fully paid sales receipts. Match existing sales and SKUs. Optional stock updates run from QuickBooks to Woo. [Intuit’s migration guide](https://quickbooks.intuit.com/learn-support/en-us/help-article/sales-channels/migrate-new-quickbooks-online-e-commerce/L1yLsHvLk_US_en_US) distinguishes Woo from Shopify and Amazon on payout reconciliation and rules out unpaid imports in the new connectors. | Adopt the store setup and searchable import history. Preview first. Support one accounting path initially to simplify reversals and duplicate detection. |
| [Xero for WooCommerce · Woo extension](https://woocommerce.com/document/xero/) | Invoice creation and payment can use different triggers. Coupons are allocated to lines. All gateways share one payment account. Paid invoices need manual handling on full refunds. | Keep invoice and collection as distinct events. Give each processor its own clearing account and expose refund status. |
| [Xero Connector · W7S extension](https://woocommerce.com/products/xero-connector/) | Preview past orders, confirm possible duplicates, inspect edits, create credit notes and optionally group sales daily or weekly. [The detailed guide](https://woocommerce.com/document/xero-connector/) covers supported gateway fees and manually previewed payout transfers. | Borrow the preview, edit comparison and settlement controls. Require explicit evidence for processor fees. |
| [Zoho Inventory · WooCommerce](https://www.zoho.com/us/inventory/help/integrations/woo-commerce.html) with [Zoho Books](https://www.zoho.com/us/books/kb/integrations/data-sync.html) | The Woo connection lives in Inventory. Choose shared or individual customers, map warehouses, optionally import opening stock once, then push stock changes from Inventory. | Make customer grouping explicit. Choose a stock owner and a cutover date before enabling quantity updates. |
| [Odoo for WooCommerce · marketplace extension](https://woocommerce.com/document/odoo-for-woocommerce-configuration/07-odoo-for-woocommerce-orders-invoices-and-refunds/) | The connector can create sales orders, optionally invoice and register payments, map statuses and carry payment references. | Stage unconfirmed orders in the channel. A new sales-order subsystem is unnecessary for the initial accounting use case. |
| [Synder · accounting middleware](https://synder.com/help/how-to-connect-woocommerce-to-synder/) | Woo alone can supply gross amounts for unsupported gateways. Synder [matches external payments to orders](https://synder.com/help/transaction-synchronization-duration-breakdown/) when the gateway is connected. | Treat a processor feed as settlement evidence for an existing sale. Prevent double counting across feeds. |

**High-volume alternative.** [Bookkeep’s historical integration](https://www.bookkeep.com/docs/apps/woocommerce/woocommerce-accounting-automation) posted a daily journal by payment method, including discounts, refunds and fees. Its documentation marks WooCommerce support discontinued in October 2026. Summary posting reduces document volume but loses native per-order customer and item detail. Offer it later only with drill-down, a distinct cutover and a hard exclusion against individual postings for the same orders.

## Merchant experience

### Proposed first release

Target a single store per organization selling in the organization's base currency. Pilot merchants should have straightforward tax rules, one confirmed payment per order and an accounting policy that permits recording the sale on the payment date. Start with immediate capture through WooPayments, subject to verification in test mode. Support other methods through explicit collection confirmation and mapping. These initial product limits can change after the pilot.

| Stage | Included |
|---|---|
| Read-only preview | Orders, variations, shipping, customer-facing fees, coupons, taxes, payment references and individual refunds. Show mappings, possible duplicates and account totals. No financial documents, stock movements or messages. |
| Private posting pilot | Approved, fully paid sales using mapped non-stock items or explicitly approved income lines. One shared customer per store by default. Record payments to clearing. Record eligible refunds against approved orders and show exceptions for review. Identify and link existing sales documents. |
| Version 1 release | Scheduled imports, optional automatic posting for proven cases, full and partial refund accounting after tax tests pass, approved refund payments, settlement worksheet with manually confirmed fees and transfers, bank-feed matching and repair controls. |
| Later releases | Inventory accounting and cost of goods sold (COGS), per-buyer creation, multiple stores, processor files and APIs, unpaid invoices, FX, deposits, split tenders, gift cards, disputes, summary posting and more channels. |

WooCommerce owns orders, fulfillment, prices, discounts and store-side refunds. Bigcapital owns the books, numbering, account choices, period locks and reconciliation. The processor supplies actual settlement amounts. Importing a transaction must never charge a card, send a refund, email a buyer, change fulfillment or write stock back to Woo.

### Connect and preview

1. **Connect.** In **Sales → Sales Channels → Connect WooCommerce**, enter the store URL and a display name. Approve Read/Write access on the store to enable order webhooks. Confirm the connected site and detected capabilities. Preferences links to the same management page.
2. **Choose the cutover.** Default to today in the confirmed accounting timezone. Show a small sample of recent orders without posting. Let the merchant select an earlier open date after reviewing prior imports, manual entries, opening clearing balances and other connectors. Show the tax and inventory policies being assumed.
3. **Map.** Choose a base-currency customer, branch when enabled, income accounts, tax rates, gateway clearing accounts, processor expense account and real bank. Suggest exact item matches. Flag unfamiliar rates, tenders and products before posting.
4. **Preview.** Show counts and totals by day, gateway and currency with separate sales, tax, refunds, pending money and exclusions. Each row opens the original Woo order, proposed lines, account effects and any matching Bigcapital documents. An example exception reads “VAT 5% on shipping has no matching rate. Map this rate to retry 12 orders.”
5. **Approve.** Review selected eligible rows or a specific batch with its total. Recheck remote and local data before posting. Changes invalidate approval for the affected rows. Require a separate opt-in for future automatic posting, with a preview of its filters. Keep historical imports approval-only.
6. **Close the period.** Compare the import register with Woo and the clearing account with the processor statement. Use the settlement worksheet to record verified fees and match the net payout to the bank. Display every remaining difference.

### Everyday use

| Screen | What the user sees and can do |
|---|---|
| Channel list and overview | Store, connection health, last successful scan, coverage through date, latest error, amount awaiting review, unsettled balance. Sync now, pause, reconnect and disconnect. |
| Orders and refunds | Filter by date, order number, gateway, status or error. States include Waiting for payment, Ready, Needs review, Posted, Linked, Excluded and Retry scheduled. Show an order timeline, source vs booked amounts, and links in both directions between the register and Bigcapital documents. |
| Review | Correct a mapping and preview its effect on held rows. Confirm collection with date and proof, link an existing invoice and payment, resolve a refund, exclude with a reason or retry a transient failure. Bulk approval is limited to unchanged, eligible rows. |
| Settlements | Opening balance, collected payments, confirmed cash refunds, fees, transfers and outstanding balance per gateway. Select statement transactions, attach a payout reference and match a bank line. Surface unknowns and amounts still in transit. |
| Settings and history | Versioned mapping changes, sync runs, approvals, failures and exclusions with actor and timestamps. Export a redacted CSV of the register and reconciliation. Sensitive connection settings require separate permissions. |

A bookkeeper can review imports without access to credentials. A manager grants connection and automation rights. Require the underlying invoice, payment, credit, banking and branch permissions for each action. An accountant can see read-only links and exports within their existing access.

## Posting rules

### What qualifies as a sale

Use the [Woo order data](https://developer.woocommerce.com/docs/apis/rest-api/v3/orders/) and a tested rule for the specific gateway. Both the payment and recognition conditions must pass. [Order status](https://woocommerce.com/document/managing-orders/order-statuses/) alone is insufficient. [Cash on delivery](https://woocommerce.com/document/cash-on-delivery/) can be Processing before collection, and [WooPayments authorizations](https://woocommerce.com/document/woopayments/settings-guide/authorize-and-capture/) can precede capture.

| Source situation | Bigcapital action |
|---|---|
| Checkout draft, pending payment, on hold or authorization only | Stage or ignore drafts. Wait for collection. No invoice, payment or inventory entry. |
| Processing or completed, approved immediate-capture method | Require paid timestamp, stable payment reference, tested evidence of full collection, matching currency and total, and an eligible sale date. If the store cannot establish these, request confirmation. Issue a delivered invoice and apply one Payment Received for the gross amount. |
| Cash on delivery | Require completion, a paid date, a mapped cash or bank account and explicit confirmation of one full cash collection. Use the WooCommerce payment reference if supplied or generate a stable reference from the order. |
| Bank transfer, check, manual status, missing online payment reference or unknown gateway | Require a user to identify the collection date, amount, account and supporting reference. Match an existing payment first. A direct bank receipt goes to the actual receiving account once. A courier remittance can use separate clearing. |
| Payment before fulfillment or sale recognized before payment | Hold for accounting review if recognition and collection fall on different accounting dates or a prepayment liability is needed. Later support deposits, invoices on fulfillment and payments on their own dates. |
| Failed or cancelled before payment | Exclude with a visible reason. A later verified payment reopens eligibility. |
| Cancelled, deleted or financially edited after posting | Show the difference. Preserve the posted document, links and reconciliation. Require a reviewed credit, correction or reversal. A status change alone cannot reverse money. |
| Refunded at first import or refund arrives first | Fetch the parent and all refund records. Reconstruct and preview original gross sale and each dated credit separately. If the original was booked earlier, link it first. Hold the group if the history cannot be established. |
| Split, partial, zero-value, mixed currency, negative fee, store credit, gift card, exchange, chargeback or custom plugin semantics | Explain what is unsupported and preserve the record for manual resolution. Never assume the full order total was collected. |

Use the confirmed payment date for the initial same-day sale policy, the refund event date for the credit and the actual cash movement date for the refund payment. Preserve original UTC instants and convert to the configured accounting timezone before comparing dates. Never shift a locked date to today. Confirm the policy with the merchant's accountant. For example, [IFRS 15](https://www.ifrs.org/issued-standards/list-of-standards/ifrs-15-revenue-from-contracts-with-customers/) ties recognition to transfer of control, which may differ from payment.

### Mapping contract

| Woo data | Bigcapital representation and validation |
|---|---|
| Store, order ID, number and line ID | Keep durable store-scoped IDs and line links. Use native document numbering and a human reference such as “West Shop · Woo #1042”. A displayed order number can change. |
| Customer ID or guest | Use a preselected store customer when permitted. Keep the order reference. If named invoices are required, map the specific buyer to an existing customer or hold. Later create customers by stable store customer ID with consent. Never merge by email alone. |
| Product and variation | Resolve a saved variation mapping first, then product for simple products. Suggest a unique exact SKU for confirmation. Reject ambiguous, archived or unsellable items. Allow an explicit description plus income-account policy for non-stock sales only. Never silently substitute a parent item or bypass inventory. |
| Quantity, subtotal, total, coupon lines | Preserve quantity. Derive the tax-exclusive rate from the post-discount line total divided by quantity. Retain original subtotal and coupon allocations for inspection. Set native discounts to zero on these net lines. Never subtract the coupon total again. |
| Shipping and fee lines | Use separate mapped income lines with their own taxes. A surcharge billed to a buyer and a fee deducted by a processor are different events. Only a processor record or reviewed statement can justify a processing expense. |
| Tax rates and prices including tax | Map Woo rate IDs to existing Bigcapital rates, verifying historical percentage and tax treatment. Use Woo's exclusive line amounts and tax breakdown even for inclusive display prices. Support one reproducible rate per line initially. Hold missing, compound, disabled or mismatched tax. Distinguish exempt from zero-rated. |
| Payment method and transaction ID | Map the stable method ID to a base-currency account. Use a separate bank-type clearing account per online gateway for native transfers. Cash on delivery also accepts a cash account. Reject currency conflicts, disabled accounts and using the payout bank as its own clearing account. |
| Branch, warehouse and reporting | Pin the branch when required. Retain store ID on all links for channel reporting. Require explicit warehouse and batch policies before inventory support. Keep tracking categories optional and independent of identity. |

Use decimal arithmetic and the supported currency precision throughout. Request enough Woo precision, then compare persisted amounts at the currency's minor unit. Check each line, each tax rate and the total. Sum discounted merchandise, shipping, customer fees and their respective taxes exactly once. Compare with the original order total before refunds. Recompute the native document during preview and recheck inside the posting transaction. A difference of even one minor unit stays visible for review. Never plug a difference into revenue or tax.

### Refunds and physical returns

1. Discover individual [refund records](https://developer.woocommerce.com/docs/apis/rest-api/v3/refunds/) even when the order status is unchanged. Key by store, order and refund ID. Preserve line, shipping and tax allocations. Limit cumulative amounts and quantities to the original sale less prior credits. Require allocation for amount-only goodwill refunds.
2. Create one published credit note for the approved economic reversal, linked to the original sale through the channel. Reverse the original income and tax mappings. An already paid invoice stays paid. A future unpaid workflow can apply available credit to its outstanding balance.
3. Record a **credit note refund** from the correct clearing or cash account only for a verified return of funds. Keep a manual Woo refund open until evidence arrives. Reuse the original credit if cash is confirmed later. Bigcapital never instructs the gateway to pay the customer. [Woo refund behavior](https://woocommerce.com/document/woocommerce-refunds/)
4. Treat restocking separately. The [refund API](https://developer.woocommerce.com/docs/apis/rest-api/v3/order-refunds/) exposes `refunded_payment`, while `api_restock` is a write-only instruction. A refund alone cannot establish a physical return. Use financial-only lines in the pilot. Later require returned quantity, destination, batch and original cost evidence.

## Worked example

Assume a two-decimal currency, one gateway, zero opening balance and an approved 10% rate on goods and shipping. An order contains 100.00 of goods, a 10.00 coupon, 10.00 shipping and 10.00 tax. The buyer pays **110.00**. The merchant later refunds 20.00 plus 2.00 tax. The processor retains 3.00 and deposits **85.00**. These are illustrative accrual entries using native documents.

| Event | Debit | Credit | Clearing balance |
|---|---|---|---:|
| Invoice issued | Accounts receivable 110 | Sales 90, shipping 10, tax payable 10 | 0 |
| Payment collected | Gateway clearing 110 | Accounts receivable 110 | 110 |
| Credit note issued | Sales 20, tax payable 2 | Accounts receivable 22 | 110 |
| Refund confirmed | Accounts receivable 22 | Gateway clearing 22 | 88 |
| Verified processing fee | Processing expense 3 | Gateway clearing 3 | 85 |
| Payout transferred | Operating bank 85 | Gateway clearing 85 | 0 |

**Expected result.** Net sales including shipping are 80.00, tax payable is 8.00, processing expense is 3.00, and both receivables and clearing close at zero. The bank deposit matches the transfer without adding revenue. Until the refund is paid, the customer retains 22.00 of available credit.

**Settlement rule.** Closing clearing = opening clearing + captured payments − cash refunds − verified fees − net payouts ± documented adjustments. Compare to the statement balance, which can include funds still in transit. For a payout covering multiple orders, group statement lines by processor account, currency and payout ID. Enforce one allocation per movement or track partial allocations explicitly. Keep unexplained differences open.

For v1, enter or link the actual statement fee and net bank transfer with an approval preview. Match a bank-feed transaction to that transfer or categorize the feed as the transfer once. Prevent a second transfer when the bank line already exists. Later import [WooPayments transaction and payout exports](https://woocommerce.com/document/woopayments/managing-money/) with file deduplication, row validation and a reconciliation preview. Other gateways need their own evidence. Never infer fees from a short deposit.

## Implementation

### Module boundaries

The shared [SalesChannels module](../packages/server/src/modules/SalesChannels) owns the register, mappings, order review, duplicate protection and posting. The [WooCommerce connector](../packages/server/src/modules/EE/SalesChannels/WooCommerce) implements the shared `ChannelConnector` interface. It owns authorization, API transport, credential handling, order and refund reads, and normalization. Its [connection dialog and browser authorization flow](../packages/webapp/src/ee/sales-channels/woocommerce) live in the webapp's Enterprise directory. The shared page and order register remain in `containers/Sales/SalesChannels`.

The adapter returns a normalized order with store and source identifiers, revision, dates, status, currency, buyer reference, line IDs, quantities, net amounts, rate IDs, tax amounts, shipping, surcharges and payment evidence. A refund has its own identity, parent reference, allocations and evidence of funds returned. Keep the settlement feed separate. The preview and posting paths use the same mapping and calculation service.

### Connection and security

- Use the [WooCommerce REST API](https://developer.woocommerce.com/docs/apis/rest-api/) under the store's actual WordPress base path and `/wp-json/wc/v3`. Avoid reading WordPress database tables. Probe read permissions, pagination, refund discovery and date filters during setup. Test standard and High-Performance Order Storage (HPOS) stores.
- Follow [Woo application authentication](https://developer.woocommerce.com/docs/apis/rest-api/authentication/). Redirect to `/wc-auth/v1/authorize` with `scope=read_write`. Use a single-use random flow identifier for `user_id`, bound server-side to the initiating admin, workspace, approved store URL and expiry. Use fixed Bigcapital HTTPS callback and return URLs. Persist keys encrypted before responding HTTP 200 to Woo's JSON callback. Verify the keys against the original store before activation. A browser return alone cannot activate a connection.
- Send credentials only through the HTTPS authorization header. Require a canonical HTTPS store URL, allow subdirectories, reject userinfo and redirects, and enforce public IP checks on DNS resolution and actual connections for IPv4 and IPv6. Block loopback, private and metadata destinations, including after DNS changes. Enforce bounded timeouts and response sizes. Apply this to probes, pagination and reconnects. See [OWASP request forgery prevention](https://cheatsheetseries.owasp.org/cheatsheets/Server_Side_Request_Forgery_Prevention_Cheat_Sheet.html).
- Keep keys and webhook secrets encrypted with a versioned, separately managed key. Redact callbacks, logs, errors, traces and queue payloads. Store only needed accounting fields. Avoid raw order bodies by default. Expire transient snapshots under a configurable policy while retaining minimal posting identities and audit links. See [OWASP secrets management](https://cheatsheetseries.owasp.org/cheatsheets/Secrets_Management_Cheat_Sheet.html).
- Register `order.created` and `order.updated` with a dedicated secret and a fresh opaque delivery URL on every approval. Follow [Woo webhook headers and topics](https://developer.woocommerce.com/docs/apis/rest-api/v3/webhooks/). Confirm the [initial setup ping](https://woocommerce.com/document/webhooks/) for each ID without accepting order data. Validate the current route, topic, hook ID and base64 HMAC-SHA256 over the original bytes before saving a change marker. Fetch the current order from the pinned store before acting.
- Pause blocks imports and preserves the register. Disconnect invalidates routing, removes local credentials and retains links and books. Remove the connection's webhooks only after checking the delivery URL. Revoke the API key separately in WooCommerce. Reconnect the same store to its prior identity. Require explicit migration and overlap checks for a changed URL or cloned store.

### Reliable synchronization

1. **Scan.** Capture an upper bound at the start of each run. Scan [orders](https://developer.woocommerce.com/docs/apis/rest-api/v3/orders/) using `modified_after`, `modified_before` and `dates_are_gmt=true` with a safety overlap. Include orders created before cutover that were paid later. Filter eligibility on the accounting date. Walk pages in stable order, consulting the pagination headers. Store source ID, modified time and a hash of relevant fields to handle same-second edits.
2. **Scan refunds independently.** Page through [GET /refunds](https://developer.woocommerce.com/docs/apis/rest-api/v3/refunds/) with its own creation-time window, timezone handling and checkpoint. Fetch [order-level detail](https://developer.woocommerce.com/docs/apis/rest-api/v3/order-refunds/) as needed. A new refund may belong to an old order. If the global list is unavailable, surface degraded coverage and require a tested full rescan strategy before enabling automatic refunds.
3. **Stage durably.** Upsert the source record and outstanding work in one tenant transaction. Checkpoint only after the whole bounded scan is durable. Per-row holds remain independently replayable. Re-scan an overlap on restart. Handle changing page counts with repeat passes and periodic wider comparisons. A deleted or unreachable order triggers investigation.
4. **Plan.** Re-fetch the latest state, normalize, resolve saved mappings, identify duplicate candidates and compare amounts to native calculations. Bind approvals to source version, mapping version and proposed documents. Serialize work by store and parent order. If an update arrives mid-run, retain a pending revision and re-read it.
5. **Post.** In one tenant transaction lock the source, recheck connection generation, actor permissions, subscription, period, mappings and document state. Claim each economic event by unique key, call the domain commands with the same transaction, verify totals and required ledger effects, and store links. Roll back everything on a critical failure. Fetch external data outside the transaction. Publish safe notifications after commit.
6. **Recover.** A BullMQ scheduler processes durable outstanding work even if queue publication failed. Start with a staggered 15-minute poll and nightly reconciliation. Respect rate limits and retry delays with bounded exponential backoff and jitter. Pause on revoked credentials. Put exhausted retries in a visible queue. Replaying a successful operation returns the existing links.

For cutover, compare outstanding processor balances against opening entries. Use one source for sales per period. Treat order number, date and amount matches as suggestions. Require a human to verify the customer, currency, tax, amount and payment reference before linking existing documents. If an invoice was booked without a payment, allow only the missing payment after checking the open amount. If only a bank deposit exists, resolve its classification before importing the sale. A link reserves the same posting identity as an import. A missing or manually changed local document goes to review. Never recreate it automatically.

### Data model and duplicate prevention

Use separate Knex migrations in the system and tenant databases. The following table names are proposals. External IDs are strings. Monetary values use decimal columns with currency codes.

| Location and proposed tables | Purpose and critical constraints |
|---|---|
| System · `sales_channel_routes`, `sales_channel_auth_flows` | Opaque routing ID → tenant and stable store key, connection generation and lifecycle. Short-lived authorization state. Keep orders and buyer data in the tenant database. Activate routing only after tenant setup succeeds. Clean up abandoned flows. |
| Tenant · `sales_channel_connections`, `sales_channel_mappings` | Stable store identity, provider, canonical URL, encrypted secrets, status, policy, authorizing principal, cutover, timezone and mapping versions. Unique provider and canonical store per tenant. Retain logical identity through key rotation. |
| Tenant · `sales_channel_runs`, `sales_channel_checkpoints`, `sales_channel_inbox` | Coverage, page progress, per-stream cursor, pending work, attempts and sanitized errors. Deduplicate transport by store, webhook ID and delivery ID. A unique delivery is still subject to accounting checks. |
| Tenant · `sales_channel_records`, `sales_channel_links` | Minimal order and refund snapshots, economic revision, approval, status, native document and line links. Unique store, object kind and source ID. Unique store, event kind and event key for each accounting effect. Preserve superseded links and audited exclusions. |
| Tenant · `sales_channel_settlements`, `sales_channel_allocations` | Unique processor account, currency and payout reference. Link selected payments, refunds, fees, bank transfer and bank match. Lock allocations against concurrent reuse. |

Use one invoice claim per store and order. Preserve both the order ID and the payment reference even when a user confirms an offline payment. For single-payment orders, also enforce one collection per order and a separate tenant-wide unique processor, merchant account and transaction ID when provided. Credit and cash refund are distinct claims per refund. A mapping revision, new webhook ID, job retry, key rotation or connection generation must never create a new sale. If two integrations cannot establish a common processor identity, require reviewed linking or one designated owner of payment posting.

### Fit with the current Bigcapital code

Reviewed at commit `2e9751b4b`. These are code observations and proposed work. The linked paths are relative to this repository.

| Area | Reuse and required work |
|---|---|
| Tenant context and scheduling | Follow the [Plaid webhook](../packages/server/src/modules/BankingPlaid/BankingPlaidWebhooks.controller.ts), [tenant lookup](../packages/server/src/modules/BankingPlaid/command/SetupPlaidItemTenant.service.ts), [worker](../packages/server/src/modules/BankingPlaid/jobs/PlaidFetchTransactionsJob.ts) and [scheduled tenant checks](../packages/server/src/modules/Idempotency/IdempotencyCleanup.processor.ts). [Webhooks](../packages/server/src/modules/Webhooks/WebhookDeliverer.service.ts) delivers outbound events. Add a separate inbound controller. Never accept a tenant ID from an incoming event. |
| Authority | The Plaid worker runs without a user. The [invoice transformer](../packages/server/src/modules/SaleInvoices/commands/CommandSaleInvoiceDTOTransformer.service.ts) reads the authorized user's ID. Persist an explicit grant, revalidate membership and permissions at execution, use the approving user for manual batches and a documented automation identity for scheduled work. Audit both grant and actual action. Pause if authority is lost. |
| Posting | Reuse [Stripe's transactional claim and link pattern](../packages/server/src/modules/StripePayment/CreatePaymentReceivedStripePayment.ts) and [UnitOfWork](../packages/server/src/modules/Tenancy/TenancyDB/UnitOfWork.service.ts). The [24-hour HTTP idempotency window](../packages/server/src/modules/Idempotency/Idempotency.constants.ts) cannot cover historical imports. [CreateSaleInvoice](../packages/server/src/modules/SaleInvoices/commands/CreateSaleInvoice.service.ts) reads the customer outside the supplied transaction. Use committed mappings initially. Pass the same transaction through [payment creation](../packages/server/src/modules/PaymentReceived/commands/CreatePaymentReceived.serivce.ts) and honor [its validators](../packages/server/src/modules/PaymentReceived/commands/PaymentReceivedValidators.service.ts). |
| Taxes | [Invoice accrual](../packages/server/src/modules/SaleInvoices/ledger/InvoiceAccrualGL.ts) and [cash-basis payment](../packages/server/src/modules/PaymentReceived/commands/PaymentReceivedCashGL.ts) include tax entries. [Receipt](../packages/server/src/modules/SaleReceipts/ledger/SaleReceiptGL.ts), [credit note](../packages/server/src/modules/CreditNotes/commands/CreditNoteAccrualGL.ts) and [cash refund](../packages/server/src/modules/CreditNoteRefunds/commands/RefundCreditNoteCashGL.ts) builders lack equivalent explicit tax lines. [ItemEntry](../packages/server/src/modules/TransactionItemEntry/models/ItemEntry.ts) derives tax from quantity × rate. Test discount handling, tax reversal by rate and both bases of the [tax liability report](../packages/server/src/modules/FinancialStatements/modules/SalesTaxLiabilitySummary/SalesTaxLiabilitySummaryRepository.ts). Extend native credit and refund accounting before posting taxable refunds. |
| Transaction safety | [Invoice ledger](../packages/server/src/modules/SaleInvoices/subscribers/InvoiceGLEntriesSubscriber.ts) and [tax](../packages/server/src/modules/TaxRates/subscribers/WriteInvoiceTaxTransactionsSubscriber.ts) subscribers use default event error handling. Require propagation of critical failures and inject faults to prove rollback. Suppress customer communication at the [invoice](../packages/server/src/modules/SaleInvoices/subscribers/SaleInvoiceSmsNotificationSubscriber.ts) and [payment](../packages/server/src/modules/PaymentReceived/subscribers/PaymentReceivedSmsNotificationSubscriber.ts) notification boundaries. Keep accounting subscribers active. |
| Credits and stock | Use [credit creation](../packages/server/src/modules/CreditNotes/commands/CreateCreditNote.service.ts) and expose a narrow [refund command](../packages/server/src/modules/CreditNoteRefunds/commands/CreateRefundCreditNote.service.ts) from [its module](../packages/server/src/modules/CreditNoteRefunds/CreditNoteRefunds.module.ts). Validate withdrawal account and currency. [Inventory credits](../packages/server/src/modules/CreditNotes/commands/CreditNotesInventoryTransactions.ts) record stock IN. The [movement mapper](../packages/server/src/modules/InventoryCost/utils.ts) carries the sale rate into [average costing](../packages/server/src/modules/InventoryCost/commands/InventoryAverageCostMethod.ts). Prove original-cost restoration before enabling stock returns. |
| Settlements | [Native transfer rules](../packages/server/src/modules/BankingTransactions/constants.ts) restrict account types. The [default Stripe clearing account](../packages/server/src/modules/Accounts/Accounts.constants.ts) is an other current asset. Select a separate bank-type clearing account to pair [bank transactions](../packages/server/src/modules/BankingTransactions/commands/CreateBankTransaction.service.ts) with [cashflow matching](../packages/server/src/modules/BankingMatching/queries/GetMatchedTransactionsByCashflow.ts). Test the direction from the operating bank, eligibility and prevention of duplicate matches. A payout register is new work. |

### API and webapp

| Proposed operation | Contract |
|---|---|
| `GET /sales-channels/woocommerce`, `POST /sales-channels/woocommerce/authorize` and `POST /sales-channels/woocommerce/authorize/finish` | Read channel status, begin approval and complete the browser return. |
| Public `POST /sales-channels/woocommerce/authorize/callback` and `POST /sales-channels/woocommerce/webhooks/:route` | Separate authentication exchange and signed notification paths. No general tenant or posting access. |
| `PUT /sales-channels/woocommerce/preferences` | Save `stock_sync_enabled` and the optional `transaction_start_date` against the current connection `version`. Return the updated channel. |
| `POST /sales-channels/woocommerce/sync` | Start a sync using the saved date and return the updated register. No dates are required in the request. |
| `GET` and `PUT /sales-channels/:id/mappings` | Fetch suggestions and save a validated version. Return affected held rows. No retroactive reposting. |
| `POST /sales-channels/:id/preview`, `GET /sales-channels/:id/runs/:runId` | Asynchronous date range, proposed totals, conflicts and exclusions. Return a run ID for status and pagination. |
| `GET /sales-channels/:id/records`, `POST /sales-channels/:id/actions` | Search and inspect. Approve, link, confirm, exclude, retry, sync, pause, resume or disconnect through validated action-specific DTOs. Reject stale approvals with a conflict and a refreshed preview. |
| `POST /sales-channels/:id/settlements/preview` and `POST /sales-channels/:id/settlements` | Validate selected movements and difference, then commit a reviewed settlement exactly once. Return native links. |

Use the [Sales menu](../packages/webapp/src/constants/sidebarMenu.tsx), [dashboard routes](../packages/webapp/src/routes/dashboard.tsx) and [preferences menu](../packages/webapp/src/constants/preferencesMenu.tsx). Build Blueprint tables, drawers and wizard steps under `containers/Sales/SalesChannels`. Localize copy, format dates and currencies per workspace and include keyboard operation, accessible error text and RTL tests. Add camelCase DTOs and OpenAPI schemas, retain snake_case on the wire, regenerate the SDK with `pnpm run generate:sdk-types` and use [useApiFetcher](../packages/webapp/src/hooks/useRequest.tsx) with `enableCamelCaseTransform: true`.

## Delivery plan

**Planning estimate.** Allow roughly **9–13 calendar weeks** for v1 with two engineers working across server and webapp, regular QA and an accountant reviewing fixtures and close results. Re-estimate after the first week, especially if native tax reversals need broader changes. Inventory publishing and automatic processor feeds are separate projects.

| Phase | Indicative time | Work and exit criterion |
|---|---:|---|
| 0 · Validate the accounting model | 1 week | Pair engineering with an accountant and two pilot merchants. Collect sanitized order, refund and processor statement fixtures. Run the worked example against native commands in a test tenant. Identify capture evidence, tax gaps, expected volumes and cutoff policy. Agree on supported versions and gateways. |
| 1 · Connect and preview | 2–3 weeks | Build tenant routing, secret storage, Woo client with webhook management, paged order and refund scans, setup, mapping and preview. Demonstrate a repeatable historical scan with exact source totals and zero financial effects. |
| 2 · Post approved sales | 2 weeks | Introduce durable claims, audited approvals, invoice and payment transaction, duplicate linking, posted document links and review queue. Start a private pilot only after replay, notification and rollback tests pass. |
| 3 · Handle credits and settlement | 2–3 weeks | Complete tax reversal support, approved credit and cash refund workflows, fee entry, payout worksheet and bank match. Reconcile a complete statement including a partial refund and money still in transit. |
| 4 · Automate and release | 2–4 weeks | Enable scheduled posting for eligible stores, webhook reconciliation, health alerts, repair scans and controlled rollout. Allow at least one complete settlement cycle in pilot. Require reviewed close results before general availability. |

**Suggested work packages, in dependency order**

1. Document expected postings with executable fixtures. Add native tax and refund regression tests before touching the connector.
2. Add migrations, permissions, connection lifecycle, encrypted credential handling and the Woo client with webhook management. Build webapp setup against the DTOs in parallel.
3. Add normalized records, polling, durable checkpoints and a replayable preview. Build the mapping editor, review table and native links.
4. Implement explicit worker authority, transaction failure propagation and customer notification suppression. Add the posting service and existing-document matching.
5. Implement the native tax reversal fixes, linked partial credits and separate refund payments. Add the settlement worksheet, transfer matching and clearing report.
6. Add automation opt-in, webhook acceleration, repair tooling, monitoring, rollout controls and merchant documentation. Regenerate the SDK with each API change.

For implementation use Node 22 via `nvm use`. Run `pnpm run build:server` before system and tenant migrations on disposable databases. Exercise upgrades and fresh installs. Use server unit and e2e tests, SDK type checks and Playwright with the repository's `data-testId` convention. Test Woo using test mode and controlled fixtures, never real charges or refunds.

### Follow-on roadmap

- **Inventory.** Start with mapped simple and variation SKUs, one warehouse and an agreed opening count. Post stock movements only through native sale and return commands. Protect negative stock, reservations, batch allocations, costing and historical cutoffs. Confirm financial-only credits never change quantity. Then offer opt-in Bigcapital → Woo available stock with new write consent, a quantity-difference preview, parent-managed variations, replay protection, stale-update guards and a pause switch. Never replay historical reductions against an already adjusted opening balance.
- **Processor automation.** Validate WooPayments CSVs first, then prioritize Stripe, PayPal or a local gateway based on actual merchant volume and available settlement APIs. Match processor transactions to existing payments. Extend evidence to chargebacks, reserves, fees on refunds and currency differences. Keep unresolved deductions visible.
- **Broader sales workflows.** Add multi-store management, named customer creation, offline invoice terms, deposits, partial captures, split tenders, FX and gift-card liabilities behind separate fixtures. For high volume, benchmark daily summaries grouped by store, currency, tax and gateway with order-level drill-down. Keep an exclusive posting mode per period.
- **Second provider.** Validate the shared model with a second store platform such as Shopify. Reuse the register, accounting rules and reconciliation. Keep authentication, order status, refund evidence and payouts provider-specific.

## Release tests

| Test | Required result |
|---|---|
| Basic order, inclusive prices, coupon across lines, taxable shipping and surcharge, fractional unit rate, tax rounding | Woo totals equal stored document totals and ledger detail by rate. A mismatched minor unit blocks the entire order. The worked example passes for cash and accrual reports on their respective dates. |
| Pending → processing → completed, COD, authorization then capture, delayed approval, partial capture | No premature collection. The supported flow produces one invoice, one payment and zero receivable. Unsupported cases remain visible. |
| Two partial refunds, final refund, shipping only, manual refund, refund before order, amount-only credit, prior-period sale | Each credit and refund payment occurs at most once. No automatic cash movement for an unverified refund. Tax reverses at original rates. No negative remaining credit or excess refund. |
| Same order via poll, webhook, retry and backfill, two workers, crash before and after commit, changed credentials | Exactly one set of postings. A missing queue job is recovered. Injected ledger, payment or tax failure leaves no partial document or committed claim. |
| Concurrent order edits, changed mapping, duplicate SKU, local edit or deletion, locked period, reconciled payment | Stale approvals fail. Existing records are preserved. A review row explains the conflict and the safe next step. |
| Same external IDs in two tenants or stores, forged webhook, URL redirect, revoked user, expired grant, deleted tenant | No cross-workspace data, unauthorized posting or credential disclosure. Worker rechecks permissions and stops when the connection is inactive. |
| Lost or disabled webhooks, 429, 5xx, revoked keys, page mutation, identical timestamps, daylight-saving boundary | Checkpoints recover without gaps. The scheduled scan finds missing orders and refunds. Operators can see last complete coverage and replay a bounded period. |
| Many orders per payout, prior balance, fee already booked, duplicate statement, payout in transit, bank feed arrives first | Closing balance matches the statement. Each bank deposit is matched once. No extra sales income. Unknown fees and bank differences stay open. |
| Before enabling inventory | Sell an item costing 40 for 100. A refund without a return leaves stock unchanged. A confirmed return restores one unit at 40 and reverses the original COGS. Missing batches and invalid warehouse allocations block posting. |

### Pilot, monitoring and rollback

- Begin with a feature flag off by default. Run a historical preview side by side with the merchant's Woo export and processor statement. Compare the same dates, currencies, refund timing and tax basis. Confirm who owns earlier periods. Obtain approval before the first write.
- Track last successful scan, oldest pending event, run counts by outcome, unresolved amounts, retries, duplicate claims, stale approvals, clearing differences and bank matches. Alert on expired credentials, failed jobs and two missed polling intervals. Include store and run identifiers in diagnostics without buyer details.
- Proposed release thresholds are **zero duplicate postings, zero unexplained ledger differences, zero unsolicited buyer messages and zero tenant leaks**. Every source transaction must have a disposition. Target 95% of eligible new orders staged within 30 minutes for healthy stores at pilot volume. Benchmark a 10,000-order backfill without starving another tenant. These are targets to measure.
- If a defect appears, disable posting globally or per connection and keep read-only review available when safe. Invalidate queued approvals, isolate affected run IDs, compare native links against source and ledger, then correct through approved credits or reversals respecting locks. Never bulk-delete financial history. Re-preview affected windows before resuming.

### Decisions to validate with pilot merchants

| Decision | Working default | What would change the plan |
|---|---|---|
| When can the business recognize a sale? | Same day as confirmed payment for eligible orders | Fulfillment-based recognition, deposits or cash on delivery as the main tender move those flows earlier. |
| Does Bigcapital own stock and cost? | Financial-only pilot for non-stock sellers | Stock-led retailers need opening counts, warehouse mapping and cost-safe returns before live posting. |
| Which processors and currencies matter? | One base currency and one tested immediate-capture method | Gateway statements, actual payout examples and volume determine the first settlement integration. |
| Is one invoice per order acceptable? | Native invoices with a shared retail customer where permitted | Named invoice obligations, high order volumes or separate legal numbering require another pilot design. |
| How is the feature distributed? | Use an internal rollout flag during validation | Decide Cloud and self-hosted availability, edition, pricing and support after pilot evidence. No license change is assumed. |
