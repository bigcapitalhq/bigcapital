# WooCommerce sales channel

## Using the pilot

The WooCommerce connector is covered by the [Bigcapital Enterprise License](../LICENSE.enterprise). Self-hosted servers require an active license. Cloud deployments use the existing Enterprise access policy. The workspace feature is `woocommerce`. Access checks apply to setup, the authorization callback, incoming notifications, syncing and posting. Losing access leaves stored connections and posted invoices and payments intact.

Each organization can connect multiple WooCommerce stores. Bigcapital syncs orders and refunds for each store. You can post sales individually or enable automatic posting for a store. The operator must be able to change preferences. Posting also requires permission to create invoices and payments received. Posting a sale with refunds and confirming a manual return also require permission to create and refund credit notes. Background jobs can record refunds on posted sales.

### Install for production

1. Generate a dedicated key with `openssl rand -base64 32`. Set `SALES_CHANNELS_ENCRYPTION_KEY` in the server's secret store or the root `.env`. Keep it private, backed up and identical across replicas. Losing it requires reconnecting the store. Without a valid key the page shows setup instructions and connections are disabled.
2. With Node 22 and dependencies installed, run `pnpm run build:server` and then `pnpm run tenants:migrate:latest` for existing organizations. Restart all API and worker instances with the new build and deploy the updated webapp before adding a second store. New tenants receive the tables during onboarding. The migration indexes the full canonical URL using a hash. It preserves connection IDs, encrypted credentials, mappings, sync progress and existing documents. Rolling back to one connection per provider will fail safely if an organization has multiple stores, including disconnected stores.
3. Set `BASE_URL` to the HTTPS address people use to open Bigcapital. By default, WooCommerce posts credentials to `${BASE_URL}/api/sales-channels/woocommerce/authorize/callback`. If your API uses a different address, set `WOOCOMMERCE_AUTH_CALLBACK_URL` to the full HTTPS endpoint. Forward that POST and the webhook POSTs at `/api/sales-channels/woocommerce/webhooks/:route` directly to the server without redirects or a sign-in challenge. The webhook URL defaults to the same API prefix as the callback. To override it, set `WOOCOMMERCE_WEBHOOK_URL` to the full HTTPS webhook base without the final route identifier. Preserve request bytes, content types and `X-WC-Webhook-*` headers. Keep request bodies out of proxy and tracing logs. Each API replica needs access to the same Redis service and encryption key.
4. Enable pretty permalinks in WordPress for the standard WooCommerce approval URL. The store must serve the [orders](https://developer.woocommerce.com/docs/apis/rest-api/v3/orders/) and [global refunds](https://developer.woocommerce.com/docs/apis/rest-api/v3/refunds/) endpoints with WordPress pagination headers. Instant updates also require the [webhooks API](https://developer.woocommerce.com/docs/apis/rest-api/v3/webhooks/). Use its final public HTTPS URL, including any WordPress subdirectory. Redirects and private network addresses are rejected.

### Connect a store

1. Open **Sales → Sales channels → Connectors → Add Connection**. Enter the store URL, optionally enter a display name and choose **Continue to WooCommerce**.
2. Sign in to the store with an account that can read orders and manage webhooks. Confirm the store address and choose **Approve** for **Read/Write** access. WooCommerce grants broad API permissions. Bigcapital uses write access to create and remove its order webhooks. If you enable stock sync, the account must also be able to read and update products. **Deny** leaves the current connection unchanged.
3. Return in the same tab and workspace. A successful approval opens **Transactions** with that store selected. Bigcapital checks order and refund access, then tries to install **Order created** and **Order updated** webhooks and verify both setup pings. A new connection can sync on schedule if WooCommerce rejects webhook setup or cannot deliver the pings. A failed attempt to replace existing webhooks leaves the original connection intact. Start again if the ten-minute approval expires.

The [WooCommerce application authentication endpoint](https://developer.woocommerce.com/docs/apis/rest-api/authentication/) sends the generated API credentials directly to the server. The merchant never copies keys. Redis holds the encrypted pair until the initiating administrator finishes or the request expires. Bigcapital encrypts the saved credentials and webhook secret and signs API requests using OAuth 1.0a. The store server must preserve the `Authorization` header.

**Existing connections** keep working. Select **Reconnect store** to approve webhooks for the same URL. Bigcapital attempts to remove previous subscriptions after a successful replacement or disconnect. Revoke unused keys under **WooCommerce → Settings → Advanced → REST API** and check **Advanced → Webhooks** for old Bigcapital subscriptions if cleanup could not reach the store.

**Account mappings** are prefilled when you connect a store. Bigcapital creates **WooCommerce Customers** as the store customer and **WooCommerce Sales Income**, **WooCommerce Shipping Income** and **WooCommerce Fee Income** as income accounts in your base currency. New accounts have blank codes. Stores can share these records, and reconnecting preserves your saved mappings.

Bigcapital reuses active, compatible records with matching names. If a name is ambiguous, a record is incompatible or you lack permission to create a missing record, the store still connects. Choose the mappings manually before posting.

### Manage stores and switch registers

**Sales → Sales channels → Connectors** lists each store, its URL, connection status and last sync. **Preferences → Sales channels** opens the same list. Use the row menu to view transactions, change preferences, configure account mappings, pause or resume syncing, reconnect, or disconnect. Repeat **Add Connection** for each distinct store. Hostname case and trailing slashes do not create a new identity. For an existing URL, including a disconnected store, use **Reconnect store** on the original row.

**Transactions** displays one register at a time. Search by store name or URL in the first toolbar control. Switching stores closes review dialogs and clears the filters, page and selected orders. The browser remembers the last selection for each user and organization. The first visit selects the first connected store, or the first available store if all are paused or disconnected. A link such as `/sales-channels?channelId=123` opens a specific register. Disconnected stores remain available for historical review.

Each connection has its own mappings, start date, sync progress, webhook subscriptions and retries. A failed or paused connection leaves the others running. Stores may use the same WooCommerce order and refund numbers. Payment references still have to be unique across the organization. A duplicate payment requires review, even if it appears in another store.

#### API clients

Use `GET /api/sales-channels/woocommerce/connections` to read approval readiness and the `connections` list. Pass a connection's `id` as `channel_id` in store queries and command bodies. The TypeScript SDK accepts `channelId`. Requests that omit the ID still work with a single store. An ambiguous request returns HTTP 409.

- `GET /api/sales-channels/woocommerce?channel_id=123` returns connection status, permissions and saved settings. Commands that return the updated connection also omit orders.
- `GET /api/sales-channels/woocommerce/records?channel_id=123&page=1&page_size=25` returns the saved orders in `data` and the matching `total`, `page` and `page_size` in `pagination`. Pages start at 1 and default to 25 orders, with a maximum of 100. The default order is newest first. Use `status`, `search`, `sort_by` and `sort_order` to filter or sort across pages. Set `selectable_only=true` to exclude posted orders from a bulk selection. Fetch the current page again after a sync or order action.
- `GET /api/sales-channels/woocommerce/mapping-options?channel_id=123` returns the payment `methods` and tax `rate_ids` observed across all pages.

Start a new approval with version zero and no ID. To reconnect, send the existing ID, URL and current version. The server checks the saved approval again on return and rejects a stale version. The finish request uses the original flow and browser verifier.

### Transaction start date and order sync

Open the store’s three-dot menu and select **Connector Preferences → Transaction Start Date**. Choose the first day to import and save. Bigcapital uses midnight in the organization's timezone and includes the selected day. The order date is the payment date, or the creation date while payment is pending.

New connections start on the previous calendar day. Existing stores keep their saved progress. If the date is blank, the initial scan covers the preceding 24 hours. Choosing an earlier date loads older transactions. Moving it forward keeps existing orders, posting links and exclusions, and Bigcapital continues to follow refunds on those orders.

Bigcapital starts a sync when you connect, resume, or save a different start date for an active store. Select **Sync Orders** to rescan from the saved date through the present in one click. A store without a saved date checks the last 24 hours and any missed changes. Larger imports continue in the background. By default you approve each invoice and payment. Once posted, a sale is eligible for automatic refund sync.

- **Webhooks** trigger a fresh read of the affected order after Bigcapital verifies the signature and subscription. This also picks up refunds reported on the order.
- **Every 15 minutes** the server checks modified orders and newly created refunds, including refunds on older orders. This works with or without webhooks. The BullMQ schedule runs at minutes 00, 15, 30 and 45 of each hour using the server's existing Redis queue. Keep the API worker and Redis running.
- **Recovery** starts from the last successfully scanned boundary with up to a one-minute overlap. The worker scans up to 31 days at a time, automatically shortening busy intervals to stay within the limits of 500 orders, 500 refunds and 20 additional parent orders. It yields after eight intervals and resumes in the background. Failed reads retry without advancing past missing data. Paused and disconnected stores skip background reads.
- In **Transactions**, open the three-dot menu and choose **Connection status** to see the store’s sync schedule, last sync, transaction start date, order webhooks, automatic posting, product and customer tracking, and stock sync settings. You can also select the status badge in **Transactions** or **Connectors**. The visible Transactions page refreshes the saved register every 30 seconds when no dialog or action is active. Opening the page or clicking **Refresh** reads Bigcapital's saved data.

### Post Transactions Automatically

Open the store’s three-dot menu, choose **Connector Preferences**, turn on **Post Transactions Automatically**, and select **Save**. The switch starts off for each store. **Bigcapital posts all ready orders in the background, including those already marked Ready to post when you save.** Check account mappings and exclude sales you have recorded elsewhere before you enable it. For cash on delivery, make sure WooCommerce marks an order paid and completed only after collection.

- Orders can become ready during sync, after mapping changes or when restored. Waiting, excluded and **Needs review** orders stay unposted.
- Bigcapital rechecks each order with WooCommerce, then creates the invoice and records the payment and eligible refunds together. **Transactions** shows the results on its next refresh.
- The queue tries each order independently up to three times. A later sync can retry failed orders without duplicating successful sales. If an order stays ready, check the source, permissions and account settings, then select **Sync Orders** or post it manually.
- Bigcapital uses the permissions of the person who enabled the switch. They must remain active and able to change preferences and create invoices and payments. Orders with refunds also require permission to create and refund credit notes.
- Pausing suspends posting until the store resumes. Turning the switch off or disconnecting the store stops automatic posting and keeps existing records. Disconnecting clears the preference.

### Customer Tracking

Open the store’s three-dot menu, choose **Connector Preferences**, turn on **Customer Tracking**, and select **Save**. The switch starts off for each store. To include orders already synced, select **Sync Orders** to rescan the saved transaction period.

- Bigcapital remembers each registered buyer’s WooCommerce ID for that store. For a new buyer, it looks for a unique match to the order’s billing email in customers’ primary and billing email addresses, ignoring case and surrounding spaces. Guests need a valid billing email. A name alone never links two contacts.
- If there is no match, Bigcapital creates a customer in the organization’s base currency with the available name, company, email, phone, billing address and shipping address. A registered buyer without an email needs a name or company. Existing customer details stay unchanged.
- Check the customer shown before posting. The invoice and payment use that customer. Orders without enough buyer information, with conflicting matches, or with an inactive or foreign-currency match use the default customer in **Account mappings**. Posted sales and their refunds keep their original customer.
- Enabling tracking requires permission to change preferences and create customers. Bigcapital checks those permissions again during sync. Turning tracking off or disconnecting stops imports and keeps saved customers. Unposted orders use the default customer while tracking is off.

### Product Tracking

Open the store’s three-dot menu, choose **Connector Preferences**, turn on **Product Tracking**, and select **Save**. The switch starts off for each store. To include orders already in the register, select **Sync Orders** after saving. Bigcapital checks the saved transaction period, including unchanged orders.

- Bigcapital remembers each store’s product and variation IDs. On the first sync it looks for a unique **Item code** matching the WooCommerce SKU. When either code is missing, it can match a unique full name, ignoring case and surrounding spaces. It skips ambiguous matches and leaves existing items unchanged.
- For a new product, Bigcapital creates an **inventory** item with zero opening stock, the catalog name, SKU, selling price and plain-text description. If catalog details are unavailable, it uses the order’s name, SKU and pre-discount unit price. Orders in another currency leave the selling price blank. Bigcapital uses the default item cost and inventory accounts and prefers the store’s sales account over the default item sales account.
- Posting links each product or variation to its invoice line at the order’s discounted price. Linked inventory items reduce stock in the primary warehouse when warehouses are enabled. Shipping, fees and custom lines without a product ID remain account-only lines. If a product has no active, sellable match, check the item and account settings and select **Sync Orders** again.
- Enter opening quantities before posting if your workspace prevents negative stock. If you also use **Sync stock quantities**, set opening quantities before enabling stock sync to avoid sending zero to WooCommerce. Refunds record the financial credit. Record any physical return to stock separately.
- The user who enables tracking needs permission to change preferences and create items. Bigcapital checks those permissions again during sync. Disabling tracking or disconnecting stops new imports and keeps previously saved items.

### Optional stock sync

Open the store’s three-dot menu and choose **Connector Preferences → Sync stock quantities → Save**. Each store opts in separately. Enabling stock sync for multiple stores publishes the same organization-wide balance to each of them. No quantity is reserved for any particular store. It works with the same WooCommerce approval and Redis worker in development and production.

**Check the opening quantities first.** Enabling the switch sends current Bigcapital stock to WooCommerce, replacing the store’s quantity for each match. Bigcapital uses the total quantity on hand across warehouses, rounded down to whole units with a minimum of zero.

- Bigcapital first matches an active, sellable inventory item’s **Item code** to an exact WooCommerce SKU. Enable stock management on the simple product or individual variation. Variations that share parent stock are skipped.
- If either side lacks a SKU, Bigcapital can match a unique **Item name** to the full WooCommerce product or variation name. It ignores capitalization and surrounding spaces. It skips partial matches, ambiguous names, conflicting SKUs and products whose SKU belongs to another item. If a search returns more than 500 candidates, use a unique SKU.
- A committed purchase, sale, adjustment or reversal queues a fresh check. The worker sends the latest quantity, so repeated events do not add or subtract units twice. The 15-minute scan picks up missed changes and retries failed updates. Unmatched items are checked again daily or when their local name, code or balance changes. Renaming an item matched by SKU leaves the published quantity alone.
- Stock sync sends quantities to WooCommerce independently of Product Tracking. A scheduled check leaves a WooCommerce-only stock change alone until the next local balance change or a fresh opt-in. Keep Bigcapital quantities current to avoid overwriting stock sold through the store.
- Turning the switch off stops stock updates and leaves order and refund sync running. Pausing the connection suspends both. You can change the switch while paused. Disconnecting clears the stock preference. Disabling sync does not reverse quantities already sent.

### Optional local WordPress development

For a self-hosted Bigcapital checkout and a Docker WordPress test store on the same computer, leave the WooCommerce variables blank. Use the usual development database migrations, `pnpm run dev:server` and `pnpm run dev:webapp`. The API listens on port 3000 and the webapp on port 4000.

1. With the WordPress container running, run [`./bin/woocommerce-dev/start.sh`](../bin/woocommerce-dev/start.sh) once. It defaults to `wordpress-5050-wordpress-1`. For a different installation, pass the WordPress container name, API port and Docker network in that order. The helper uses Docker, OpenSSL and the standard WordPress image layout.
2. Open [Connectors](http://localhost:4000/sales-channels/connectors) and select **Add Connection**. Enter the suggested address `http://localhost:5050`. Use `http://wordpress` if that is the store's site address and the hostname resolves to loopback. **Reconnect store** keeps the saved address.
3. Choose **Continue to WooCommerce**, then **Approve**. WordPress sends the credentials, setup pings and signed notifications through `https://bc-woo-callback.test` on its private Docker network. The browser returns directly to the same local Bigcapital tab.

The HTTPS approval callback is needed when connecting or reconnecting. Once authorized, the scheduled worker can read the local store even while webhook delivery is unavailable. No additional environment variable or operating-system cron entry is needed.

The helper installs a WordPress must-use plugin for plain permalinks and pins a local certificate only for the approval and webhook routes. The relay publishes no host ports. Run `./bin/woocommerce-dev/start.sh --remove` to remove it, the plugin and the local certificate. To renew the one-year certificate, remove the helper and start it again. Supply the same container name if you used a custom one.

The server recognizes its development script or an explicit `NODE_ENV=development`. An empty or example `BASE_URL` defaults to `http://localhost:4000` in self-hosted development. With the loopback webapp, an empty `SALES_CHANNELS_ENCRYPTION_KEY` uses a separate key derived from the existing `APP_JWT_SECRET`. Changing that secret or switching keys requires reconnecting the test store. A configured dedicated key always takes precedence.

For other local WordPress origins, `WOOCOMMERCE_LOCAL_STORE_URLS` replaces the defaults with a comma-separated list of exact single-label HTTP origins. Requests use `127.0.0.1`, the original Host header, plain permalinks and [WooCommerce OAuth 1.0a](https://developer.woocommerce.com/docs/apis/rest-api/authentication/). Use test data only because the loopback HTTP connection is unencrypted. Cloud and production deployments ignore these development settings. A remote store needs a reachable HTTPS callback for approval. Only instant updates require a reachable webhook endpoint.

### Import a sale

1. [Connect the store](#connect-a-store) for the current organization. Its original URL stays associated with the organization to preserve order identity.
2. Review the synced orders or select **Sync Orders** to refresh the register. To include older sales, change the [transaction start date](#transaction-start-date-and-order-sync) in **Connector Preferences**. Manual and automatic updates merge into the same list.
3. Open the three-dot **Store settings** menu and select **Account mappings**. Review or change the default customer and the sales, shipping and fee income accounts. [Customer Tracking](#customer-tracking) uses the matched customer when available. Select a branch when enabled. Choose a bank clearing account for WooPayments or a cash or bank account for **Cash on delivery**. Use distinct accounts if you accept both methods. Map each observed store tax ID to an active non-compound rate with the same percentage. When [Product Tracking](#product-tracking) is off, confirm that the orders you will post are non-inventory sales.
4. For manual posting, open a **Ready to post** order. Verify that you received the entire amount in one payment on the displayed date. Check the original order, the accounts and any prior bookkeeping. Then confirm **Post invoice and payment**. Bigcapital re-reads the order and records both documents in one transaction. The invoice uses net amounts after discounts. The gross payment goes to the account mapped to the payment method. The posting date uses the organization's timezone. The two documents open from the order details.
5. Check **Needs review** for changes, duplicate references and refund discrepancies. Record processor fees and bank payouts separately. A review warning never automatically reverses a sale or charges a buyer. Use **Exclude order** for sales already handled elsewhere. **Restore order** makes an excluded sale eligible for posting again.

WooPayments orders must be processing or completed and have a transaction ID. Cash on delivery orders must be completed. Both also accept a fully refunded order when all refunds reconcile to the original sale. Both methods require a paid date, the organization's base currency and amounts reproducible by the invoice engine. The connector cannot independently verify collection or detect every manual entry. Other gateways, FX and payouts require manual accounting. Pausing blocks new imports. Disconnecting removes the stored credentials and keeps the register and documents. Revoke the key in WooCommerce too.

### Undo a posting

In **Transactions**, open a posted order’s three-dot menu or **View details** and select **Undo posting**. Check the order, amount and documents in the confirmation. This works for both manual and automatic postings.

Bigcapital deletes the linked refund payments, credit notes, payment received and invoice together. It reverses the associated accounting entries and returns tracked stock to inventory. Normal stock sync can publish the updated quantities to connected stores. The WooCommerce order and any actual payments or refunds stay unchanged. Undo does not send money or contact the customer.

The order moves to **Excluded** so the next sync cannot post it again. The order, source refund history, customer and products remain available. **Correct mappings before using Restore order** because an eligible order can post immediately if automatic posting is enabled. Reposting creates new documents. For a manual return, verify the actual return date again before recording the returned payment.

You need an active connection, permission to change preferences and permission to delete invoices and payments received. Linked credits also require permission to delete credit notes. Linked refund payments require permission to refund credit notes. Bigcapital rechecks the source and the original documents before deleting anything. A changed or missing document, additional payment, applied credit, bank match, reconciliation or locked period can block the whole operation. Older postings without a stored document fingerprint must still match their original settings. Deleting a document separately leaves duplicate protection in place.

### Exclude or restore multiple orders

Select up to 100 unposted orders using the table checkboxes. Choose **Exclude** to set aside orders already recorded elsewhere or **Unexclude** to make excluded orders eligible for posting again. If automatic posting is on, restored orders can post as soon as they are ready. For a mixed selection, each button shows how many orders it affects. Posted orders cannot be selected. If a selected order changes during review, refresh the list and try again. The action updates all affected orders together.

### Partial and full refunds

To refresh older records, set **Transaction Start Date** on or before the original payment date and select **Sync Orders**. Use **View details** to check each refund and the amount left after refunds. Linked credit notes cannot be edited directly because the native credit form would discard the original tax amounts.

- **Before posting manually**, verify the original collection and choose **Post sale and refunds**. Bigcapital records the gross invoice and payment, each credit note and any confirmed return of funds together. If any part fails, none of those documents are saved.
- **After the sale is posted**, webhooks, the 15-minute job and **Sync Orders** apply new eligible refunds. The original approver must still be active with permission to change preferences and create and refund credit notes. A user with the required permissions can also select **Retry refund sync**. Each store refund ID can produce one credit and one payment. Repeated deliveries leave those documents in place.
- **For a confirmed gateway refund**, Bigcapital records a payment against the credit from the original payment account. For a [manual refund](https://woocommerce.com/document/woocommerce-refunds/), the credit stays open. After verifying the customer received the money, choose **Record returned payment** and enter the actual date. This only records the payment in Bigcapital. It never transfers money or requests a refund from WooCommerce.
- **For an incomplete refund**, check the source order. The connector uses original invoice accounts and taxes. A refund without item details can cover the entire remaining balance or part of one untaxed income category. Inconsistent dates, unmatched lines, excess amounts, changed credits or unexplained taxes require review. No refund moves inventory.

### Cash on delivery

Match the collected amount and date against the cash receipt or delivery records before approving the order. If the money has already been recorded, exclude the order. If collection is still pending, leave it unposted. When WooCommerce leaves the transaction ID blank, Bigcapital uses the channel ID and permanent order ID to generate a payment reference such as `WooCommerce 1 #123 COD`. The same reference is used for duplicate checks and retries. This does not change the WooCommerce order.

### Currency precision

The connector reads the currency on each order and uses Bigcapital's currency definitions. For example, JPY uses whole yen, USD uses two decimal places and LYD uses three. A single WooCommerce response can contain several currencies, so the connector requests enough digits for the entire catalog. Extra trailing zeros are harmless. Each row shows the order total and any refunds in the original currency, preserving extra digits for review.

Run **Sync Orders** again after upgrading to replace any amounts previously returned with only two decimals. The invoice tax migration widens the tax total to match the three decimal places available in invoice balances, payments and ledger entries. Until it is applied, only orders requiring a third decimal in the invoice tax total are held for that migration. An amount that exceeds the currency's precision or cannot be stored exactly in the ledger stays in **Needs review**. No currency conversion or rounding adjustment is performed.

## Worked example

Assume a two-decimal currency, one gateway, zero opening balance and an approved 10% rate on goods and shipping. An order contains 100.00 of goods, a 10.00 coupon, 10.00 shipping and 10.00 tax. The buyer pays **110.00**. The merchant later refunds 20.00 plus 2.00 tax. The processor retains 3.00 and deposits **85.00**. The first four entries come from posting the sale and syncing the refund. Record the fee and payout separately using the processor statement.

| Event | Debit | Credit | Clearing balance |
|---|---|---|---:|
| Invoice issued | Accounts receivable 110 | Sales 90, shipping 10, tax payable 10 | 0 |
| Payment collected | Gateway clearing 110 | Accounts receivable 110 | 110 |
| Credit note issued | Sales 20, tax payable 2 | Accounts receivable 22 | 110 |
| Refund confirmed | Accounts receivable 22 | Gateway clearing 22 | 88 |
| Verified processing fee | Processing expense 3 | Gateway clearing 3 | 85 |
| Payout transferred | Operating bank 85 | Gateway clearing 85 | 0 |

**Expected result.** Net sales including shipping are 80.00, tax payable is 8.00, processing expense is 3.00, and both receivables and clearing close at zero. The bank deposit matches the transfer without adding revenue. Until the refund is paid, the customer retains 22.00 of available credit.
