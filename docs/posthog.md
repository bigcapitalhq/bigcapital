# PostHog workflow events

The server owns the PostHog connection. Set `POSTHOG_API_KEY` to enable capture and optionally configure `POSTHOG_HOST`. The dashboard receives a boolean `analyticsEnabled` during boot. When disabled it skips interaction requests. No client-side PostHog key is required.

Events include the numeric `tenantId` when known and use its string value for the PostHog `organization` group. A signed-in actor also has a `userId`. Automated jobs and public payments use the verified owning workspace with `actorType = system`. Use workspace grouping for funnels spanning different people, public pages and background jobs.

## Event reference

| Area | Events | Counting rules |
| --- | --- | --- |
| Imports | Import file uploaded, Import columns mapped, Import previewed, Import committed, Import failed | Join by `importKey`. Previews report `readyCount`. Commits report `createdCount`. Row errors and failed requests are separate. |
| Banking | Bank account connected, Bank sync completed, Bank sync failed, Bank transaction unmatched | Each new Plaid feed account counts separately. A sync reports a final outcome for the item. |
| Reconciliation | Reconciliation started, Reconciliation completed, Reconciliation undone | One undo can void multiple reconciliations. Use `voidedCount` for that total. |
| Invoice collection | Payment link opened, Checkout started, Invoice partially paid, Invoice fully paid | Public link reads reuse the same event UUID per link. Filter checkout by `checkoutType = invoice`. Payment events count transitions on each affected invoice. |
| Estimates | Estimate approved, Estimate rejected, Estimate converted to invoice | Count committed actions. |
| Collaboration | User invited, Invitation accepted, Workspace created, Workspace switched | Invites exclude resends. A switch counts after the destination dashboard boots. |
| Billing | Subscription checkout created, Subscription checkout completed, Subscription checkout expired, Subscription started, Subscription expired, Subscription payment failed | Join checkout events by `checkoutKey`. Checkout completion and subscription activation are separate. Subscription expiry measures loss of access separately from scheduled cancellation. |
| Documents | Document uploaded, Document previewed, Document downloaded, Document linked, Document unlinked, Document deleted, Documents bulk downloaded | One ZIP counts once and includes `recordCount`. Opening a preview and saving the original count separately. |
| WooCommerce | WooCommerce store connected, WooCommerce sync completed, WooCommerce sync failed, WooCommerce order imported, WooCommerce refund synced | Use `source` and `syncType` for syncs. Orders and refunds count committed changes. |
| Inventory | Inventory adjustment published, Warehouse activated, Warehouse transfer completed, Batch created | Publication and delivery count both immediate and deferred actions. |
| Budgets | Budget created, Budget vs actual viewed | The view counts interactive report requests. |
| Recurring transactions | Recurring schedule created, Recurring schedule paused, Recurring schedule resumed, Recurring transaction generated | Segment by `transactionType` and `source` to distinguish invoices, journals and automated activity. |
| Reports | Report exported, Report printed, Report comparison enabled, Report filters applied | CSV and XLSX count successful responses. PDF export counts an explicit download. Printed measures a loaded print preview. The browser cannot confirm a physical print. Filter events follow validated submissions. |
| AI assistant | AI conversation started, AI question submitted, AI response generated, AI response failed | Regenerating an answer does not submit a new question. User cancellation is excluded from stream outcomes. |
| Customization | Custom view created, Template customized | The legacy view form emits after a successful create response. Template customization measures design changes. |
| Audit logs | Audit log viewed, Audit log filtered | A loaded view counts once. Pagination and refreshes do not count as filter submissions. |
| Enterprise | Feature restriction encountered, Upgrade prompt viewed, Upgrade clicked | Segment prompts and clicks by `surface`. A blocked API request has `source = api`. |

The current server exposes read-only custom views. Budget duplication, custom-field creation and audit-log export have no corresponding action in this version. Prefilling from actuals, reading field definitions and paging through audit entries do not indicate those actions.

## First activity per workspace

Run this query in the PostHog SQL editor across the available event history. It yields one first observed timestamp per workspace and milestone, even when different team members perform the same action. Apply reporting date filters to the resulting timestamps to avoid treating a repeated action as a first. An import must save at least one record to qualify.

```sql
SELECT
    properties.tenantId AS workspace,
    CASE event
        WHEN 'Customer created' THEN 'First customer created'
        WHEN 'Sale invoice mail sent' THEN 'First invoice sent'
        WHEN 'Expense created' THEN 'First expense recorded'
        WHEN 'Import committed' THEN 'First successful import'
        WHEN 'Bank account connected' THEN 'First bank account connected'
        WHEN 'Reconciliation completed' THEN 'First reconciliation completed'
        WHEN 'Invitation accepted' THEN 'First team member joined'
        WHEN 'Payment received created' THEN 'First payment received'
    END AS milestone,
    min(timestamp) AS first_observed_at
FROM events
WHERE properties.tenantId IS NOT NULL
    AND (
        event IN (
            'Customer created', 'Sale invoice mail sent', 'Expense created',
            'Bank account connected', 'Reconciliation completed',
            'Invitation accepted', 'Payment received created'
        )
        OR (event = 'Import committed' AND properties.createdCount > 0)
    )
GROUP BY workspace, milestone
ORDER BY workspace, first_observed_at
```

Historical data starts when tracking was enabled for each event. The query cannot recover earlier activity. Keep financial amounts, customer details, filenames, document contents, filter values, AI prompts and answers, provider errors and access tokens out of event properties.
