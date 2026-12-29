# Bank statement OCR import

`BankStatementOCRImport` extracts a single PDF, JPEG or PNG using
[LlamaExtract v2](https://developers.llamaindex.ai/llamaparse/extract/api/).
Upload a statement to create a private draft, follow its scan status, save
corrections and post the reviewed rows to the uncategorized bank feed.
Only the explicit post action writes feed entries. Categorization and
matching use the existing banking workflow. Each scan or explicit scan
retry may consume LlamaCloud credits.

## Setup

From the repository root, select Node 22 with `nvm use` and run `pnpm install`.
Configure the server in the root `.env` file. Use the [region](https://developers.llamaindex.ai/llamaparse/general/regions/)
where the key was issued. For a European project, use these settings.

```dotenv
BANK_STATEMENT_OCR_ENABLED=true
LLAMA_CLOUD_API_KEY=
LLAMA_CLOUD_REGION=eu
# LLAMA_CLOUD_PROJECT_ID=
```

Fill in the key and optionally specify a project. The default region is
`na`. The feature stays disabled with a missing key or an unknown region.
Drafts require Redis and a private, server-accessible bucket configured
through the existing `S3_*` settings. Build the server and migrate tenant
databases before starting the new API and workers.

```sh
pnpm run build:server
pnpm --filter @bigcapital/server exec node dist/cli.js tenants:migrate:latest
```

Restart the server after changing settings. To disable new scans, set
`BANK_STATEMENT_OCR_ENABLED=false` and restart. Existing drafts remain
available to their owners until cancellation or expiry.

| Setting | Default | Purpose |
| --- | --- | --- |
| `BANK_STATEMENT_MAX_FILE_SIZE_MB` | 20 | Maximum upload size in MiB |
| `BANK_STATEMENT_MAX_PAGES` | 50 | Reject longer PDFs before uploading to LlamaCloud |
| `BANK_STATEMENT_OCR_TIMEOUT_MS` | 120000 | Deadline for upload, job creation and polling |
| `BANK_STATEMENT_DRAFT_EXPIRY_DAYS` | 7 | Days from upload to expiry, from 1 to 90 |

## Import from the webapp

Open an active bank account's transactions and choose **Import → AI scan bank statement**.
The import opens in a drawer on the right. Closing it keeps
the current feed and filters in place. The spreadsheet importer is still
available from the same menu.
On a narrow toolbar, both actions appear in the overflow menu.

1. **Upload** one PDF, JPG or PNG. Check the destination account and currency,
   then choose **Scan statement** in the drawer footer to send the file for extraction.
2. **Scan** shows the queue and processing status. You can close the drawer
   after the upload finishes and resume from **Recent statements** when you
   reopen it. A failed scan can be retried with the same stored file.
3. **Review** the table. Choose **View original** or click a description to
   see the private document. Use the pencil to compare the scanned cells
   and correct a row. Enter a positive value in either Deposit or Withdrawal.
   **Save row** saves that change to the draft. Unchecking a regular row
   saves an exclusion. Check a possible duplicate only after verifying it
   is a separate transaction. Duplicate confirmations apply to the current
   review and must be repeated after reloading.
4. **Post** shows the selected totals, skipped count and any confirmed
   duplicates. **Back to review** keeps the draft open. **Post transactions**
   closes the drawer and shows the imported transactions in the account's
   uncategorized feed. If another session changed the draft, reload it and review
   the latest selection before posting.

## Upload and review a draft through the API

Use an active bank account in the current organization and a Bigcapital
identity with Cashflow Create permission. The client sends its Bigcapital
token and a single multipart field named `file`. Only the server uses the
LlamaCloud key. Start with a synthetic statement when testing.

```sh
curl --fail-with-body \
  "http://localhost:3000/api/banking/accounts/${ACCOUNT_ID}/statement-imports" \
  -H "Authorization: Bearer ${BIGCAPITAL_TOKEN}" \
  -H "organization-id: ${ORGANIZATION_ID}" \
  -F "file=@${STATEMENT_PATH}"
```

The upload returns HTTP 202 with the draft's `id`, `status`, `revision`
and `expires_at`. The `is_repeated_file` flag warns when the same uploader
has an unexpired draft or receipt for the same bytes on this account.
This warning allows a rescan. Keep the same headers for these operations under
`/api/banking/accounts/{accountId}/statement-imports`. Only the uploader
can access a draft through its original account and organization.

| Request | Purpose |
| --- | --- |
| `GET /` | List up to 50 live drafts, newest first. Use `?before={id}` for the next page. |
| `GET /{id}` | Poll while `queued` or `scanning`. Inspect `row_count` and credit usage when `ready`, `error_code` when `failed`, and `batch`, `posted_at` and `posted_count` when `posted`. |
| `GET /{id}/document` | View the private original as PDF, JPEG or PNG. |
| `GET /{id}/rows` | Read the ready draft's `revision`, ordered `rows` and validation `summary`. |
| `PATCH /{id}/rows` | Save 1–500 edits together and receive the updated rows and revision. |
| `POST /{id}/retry` | Queue a failed draft again using its stored file. |
| `POST /{id}/post` | Post the reviewed revision in one transaction and return a receipt. |
| `DELETE /{id}` | Cancel an active scan or discard an unposted draft and its original. |

For failed scans, use `error_code` to translate `QUEUE_FAILED`, `SCAN_FAILED`
or `SAVE_SCAN_FAILED`. Show a generic localized failure if the code is
missing or unknown. The API retains `error_message` for existing clients.

Send the revision returned with the rows. This example corrects one row,
excludes a second and appends a missing transaction. Omitted fields on
existing rows stay unchanged. A new row requires a date and a signed,
nonzero amount with up to three decimal places. Reference numbers can
contain up to 255 characters.

```json
{
  "revision": 1,
  "rows": [
    { "id": 12, "amount": -12.125, "date": "2026-01-19" },
    { "id": 13, "is_excluded": true },
    { "date": "2026-01-20", "description": "Missed refund", "amount": 7.5 }
  ]
}
```

A stale revision or a review request before the scan is ready returns
HTTP 409. Reload the rows before applying further edits. Expired, discarded
and inaccessible drafts return 404.

## Review checks and posting

`GET /{id}/rows` and `PATCH /{id}/rows` return the same validation fields.
Use `is_selected` to initialize the review checkboxes. Save manual
exclusions as `is_excluded`. The server checks the current feed again
when the user posts.

- A possible duplicate has the same date and signed amount as an existing
  transaction in this account or an earlier included statement row. If
  both have references, they must match. Otherwise the server compares
  descriptions. Comparison ignores case and differences in whitespace.
  Inspect `is_duplicate` and `duplicate_reasons` to distinguish
  `EXISTING_TRANSACTION` from `STATEMENT_ROW`.
- Invalid dates, unresolved or zero amounts and overlong references block
  selected rows. A currency mismatch or empty selection also blocks posting.
  Inspect `validation_errors` on each row and `summary.errors`. If currency
  is absent from the statement, the server warns and uses the bank currency.
- Confidence below 0.8 and an invalid running balance produce row warnings.
  `summary.total_deposits` and `summary.total_withdrawals` are positive
  totals for the default selection. `summary.balance_difference` checks the
  full statement, including skipped rows. It equals the opening balance
  plus all corrected signed amounts minus the closing balance. Missing or
  unusable amounts or balances yield null. A nonzero difference produces
  a warning so the reviewer can investigate before posting.

Send the last saved revision to `POST /{id}/post`. With only `revision`,
the server skips suspected duplicates. To include a verified repeat payment,
list its row ID explicitly. This example confirms one such row.

```json
{
  "revision": 2,
  "confirmed_duplicate_row_ids": [14]
}
```

Only non-excluded duplicates from this draft can be confirmed. HTTP 422
returns blocking codes and affected row IDs. Correct the draft and submit
the new revision. No rows are written when validation or any insert fails.

HTTP 200 returns the `batch`, `posted_at`, counts, totals and a
`transactions` array mapping each `row_id` to its `transaction_id`.
The existing bank-rule worker receives the committed batch for recognition.
Posting leaves ledger entries and bank balances unchanged.

For a network retry, resend the same revision and confirmations. This returns
the same receipt until the original expiry time. A different selection or
revision returns 409. Posted imports cannot be edited, cancelled or rescanned
in place. Repeated posting requests do not queue another recognition job.

## Reading a statement

- A deposit or credit is positive. A withdrawal or debit is negative.
  A single amount column keeps its sign.
- Each row includes original cell strings in `raw_data`, the first cited
  `page_number` and the lowest reported `confidence` among populated fields.
  Missing evidence is null. Always compare the result against the statement.
- The scanner looks for the statement period in page headers and footers.
  When a transaction shows only a month and day, the importer fills in
  the year if exactly one valid date fits the inclusive period. For a
  statement covering December 15, 2025 through January 14, 2026, `12/31`
  becomes `2025-12-31` and `Jan 2` becomes `2026-01-02`. The printed
  value stays in `raw_data.date`.
- Numeric dates use the day/month order indicated by consistent, unambiguous
  dates. English month names are supported. Both period boundaries need
  four-digit years to complete a yearless transaction. If either boundary
  is unclear or multiple dates fit, the transaction stays open for review.
- Ambiguous dates, conflicting amounts and ambiguous separators such as
  `1,234` leave a null value and a review code in `issues`.

Invalid files return HTTP 400, oversized uploads return 413, and a missing
active bank account returns 404. Disabled scanning returns 503.

For a single preview, send the same multipart request to `POST /extract`
under the same account path. The connection stays open until extraction
finishes. The result includes the statement summary, `transactions` and
available credit usage. Provider failures return 502, unavailable provider
access returns 503 and a timeout returns 504. No draft is created.

## Document handling

Bigcapital sends the document under a generic filename to the configured
LlamaCloud region. A preview uses memory only and attempts immediate provider
cleanup. A draft keeps the original in private object storage and saves
review data in the tenant database. The `bank-statement-ocr` BullMQ queue
carries identifiers only. An interrupted worker can resume a recorded
provider job. If submission began but the job ID could not be saved, the
draft requires an explicit retry to avoid automatically paying twice.

The worker deletes provider resources after a scan. Posting immediately
disables document access and removes the private original. Saved rows and
receipts expire on the original schedule. Expiry removes these temporary
records and preserves the posted feed entries. Cancellation removes the
original and review rows. Access ends at the expiry time
even if cleanup is delayed. Keep Redis persistent and monitor failed queue
jobs. Cleanup uses bounded retries, so restore storage and provider access
and retry failed jobs if an outage persists. Discard drafts before deleting
their bank account. LlamaCloud's [retention policy](https://developers.llamaindex.ai/llamaparse/general/data_retention/)
also covers its separate parsing cache. Review that policy before using
customer statements.
