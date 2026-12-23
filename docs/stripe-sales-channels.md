# Stripe sales channel

Use **Sales → Sales channels → Stripe** to review one-time sales made through Stripe Checkout or Stripe Payment Links. Approving an eligible sale creates one Bigcapital invoice and records one gross payment into a Stripe clearing account. The connector only reads Stripe. It never charges a card or initiates a refund.

This Enterprise connector builds on the [WooCommerce register](https://github.com/bigcapitalhq/bigcapital/pull/2050) and [Shopify connector infrastructure](https://github.com/bigcapitalhq/bigcapital/pull/2057). Bigcapital's own subscription billing and **Preferences → Payment methods** continue to use their existing Stripe configuration.

## Choose the source of each sale

Use the Stripe channel when Checkout is the merchant's original sales record. If another store already supplied the order, import it through that store and exclude the Stripe row. Two providers can describe the same sale with unrelated identifiers. Bigcapital cannot infer every match.

| Source | Treatment |
| --- | --- |
| Completed one-time Checkout or Payment Link session | Preview the items, discounts, shipping, tax and payment. Review and approve individually. |
| Collection for an existing Bigcapital invoice | Let the invoice payment integration apply the payment. The sales channel checks metadata and existing Stripe receipt identities. |
| Test session or incomplete payment evidence | Preview only. Unpaid completed sessions wait for collection. |
| Subscription, setup session, open or expired checkout, direct charge without Checkout | Outside the scan. |
| Refund, dispute, partial or manual capture, external invoice, third-party transfer or unsupported tax treatment | Review with the underlying transaction. No automatic sale or reversal. |
| Processing fee or payout | Record and reconcile separately against the clearing account. A bank deposit settles an existing balance. |

## Connect and preview

1. Use Node 22 and run `pnpm run build:server` before the system and tenant migrations described in [AGENTS.md](../AGENTS.md). The existing sales channel and Stripe invoice receipt tables are required. This connector adds no migration. The workspace needs access to the `stripe_sales_channel` Enterprise feature and the user needs permission to change preferences.
2. Keep the existing `SALES_CHANNELS_ENCRYPTION_KEY` if other channels already use it. For a new deployment generate one key with `openssl rand -base64 32`, store it securely in the root environment and share it across replicas. Keep `STRIPE_SALES_CHANNEL_POSTING_ENABLED=false` for the first run. Restart the API after changing the environment.
3. Create a dedicated [restricted Stripe key](https://docs.stripe.com/keys/restricted-api-keys) in a sandbox. Grant read access for the account, Checkout Sessions and their lines, PaymentIntents and Charges. Leave write permissions off. Review the [Stripe permission reference](https://docs.stripe.com/keys/permissions-reference) and the key's request logs if Stripe denies a read. Bigcapital accepts only `rk_test_` and `rk_live_` keys. It cannot inspect every permission granted to a key.
4. Select **Connect Stripe**, enter the test key and verify the displayed account and mode. The connection checks the authenticated account and reads a sample page of completed sessions. A successful connection alone cannot prove access to every nested object in a paid checkout.
5. Preview one to 31 calendar days in the workspace time zone. The filter uses the [Checkout session creation time](https://docs.stripe.com/api/checkout/sessions/list). The sale date uses the associated charge's creation time. Include both dates if a customer paid after midnight. A preview reads up to 500 completed sessions across all modes and up to 100 lines per one-time session. A failed or oversized scan leaves the previous preview in place.
6. Compare the register with Stripe, including discounted items, shipping and tax. Test payments can never be posted. Use **Replace API key** to move to live mode. Confirm the account first. The first live connection pins this workspace's Stripe channel to that account, including after disconnect. Changing mode or replacing a sandbox account clears the mappings. Every key replacement clears the visible preview and preserves posted documents.

## Approve and reconcile

Choose an active customer in the workspace currency, sales and shipping income accounts, a dedicated bank-type Stripe clearing account and a branch if required. Confirm that these are non-inventory sales. Map each supported Stripe tax rate to an active, non-compound Bigcapital rate with the same percentage. The invoice must reproduce the source total at native ledger precision.

After verifying a live preview, an administrator can set `STRIPE_SALES_CHANNEL_POSTING_ENABLED=true` and restart the API. Users also need both invoice and payment creation permissions. Review the original payment in Stripe, check for an existing sale, then confirm the invoice and payment in Bigcapital.

Only a fully paid, automatically captured live card payment in the base currency can qualify. The Checkout total, PaymentIntent, charge and item breakdown must agree. For [asynchronous capture](https://docs.stripe.com/payments/payment-intents/asynchronous-capture), wait for the charge's balance transaction and preview again. The connector handles [currency minor units](https://docs.stripe.com/currencies), deducts discounts once and separates supported inclusive and exclusive taxes. It does not create stock movements or email the customer.

### Example

For a 110.00 sale comprising 90.00 of products after discounts, 10.00 of shipping and 10.00 of tax, the gross payment clears the receivable. If Stripe retains 3.50 and pays out the remainder, reconcile the last two entries separately.

| Entry | Debit | Credit | Created by |
| --- | --- | --- | --- |
| Invoice | Receivables 110.00 | Sales 90.00, shipping 10.00, tax payable 10.00 | Approval |
| Payment | Stripe clearing 110.00 | Receivables 110.00 | Approval |
| Fee | Processing fees 3.50 | Stripe clearing 3.50 | Separate entry |
| Payout | Bank 106.50 | Stripe clearing 106.50 | Separate transfer |

Re-run the **original session creation dates** to catch later refunds or disputes. The original postings remain linked and a change appears for review. Record any necessary credit and cash refund separately. There is no background sync or refund-date scan.

## Reliability and recovery

- The key is encrypted for the specific organization, Stripe account and mode. Rotation invalidates stale previews. Pause blocks scans and approvals. Disconnect removes the saved key and preserves history. Revoke the old key in Stripe too.
- The provider ID in the snapshot stays complete. The register indexes a digest because Checkout IDs can exceed its 64-character key. Approval fetches the original session and all [line items](https://docs.stripe.com/api/checkout/sessions/line_items) again. A changed source, stale revision or invalid mapping blocks the write.
- Posting reserves both the Checkout session and PaymentIntent in the tenant's existing Stripe invoice receipt table. The channel uses a deterministic `sales-channel:` receipt identifier. Invoice webhooks and channel approvals therefore compete for the same unique payment identities. The claim, native invoice, payment, ledger verification and record links commit together. An approval retry returns the original links.
- To suspend all new Stripe postings, set the posting flag to false and restart the API. Use the linked documents to investigate differences. Preserve the register and receipt rows during recovery.

## Delivery plan

1. **Pilot the reviewed workflow in this PR.** Compare a sandbox preview with Stripe's Dashboard, including a discount, shipping, a failed payment and a partial refund. Test concurrent approvals and rollback with simulated live data in a disposable tenant. With merchant approval, reconcile a limited live period before expanding access.
2. **Add settlement reconciliation.** Join balance transactions to existing payments, account for fees, reserves and adjustments, then match each payout to a bank transfer. Verify opening and closing balances against a complete Stripe statement before enabling settlement writes.
3. **Handle returns and disputes.** Track each refund and dispute by its own immutable identifier. Link partial credits to original tax lines and record the return of money only with confirmed evidence. Exercise closed periods and repeated deliveries.
4. **Expand coverage after reconciliation passes.** Evaluate incremental scans, signed event notifications and scheduled repair scans. Treat subscription invoices and direct PaymentIntents as separate sources with explicit ownership and duplicate checks before supporting them.
