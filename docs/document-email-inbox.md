# Receive documents by email

Each user can create a personal address in each workspace. Mail goes through
[Resend Receiving](https://resend.com/docs/dashboard/receiving/introduction).
Bigcapital uses one receiving domain and assigns random addresses on demand.
It does not need access to a user's existing mailbox.

## Use the inbox

1. Open **Documents → Received documents → Create my address**. Check the
   workspace name, then click the copy icon to the right of the address.
   Creating and using an inbox requires an active, verified user with both
   View and Create permissions for Attachments. Personal inboxes use a
   signed-in session. API keys cannot open them.
2. Send a new email or forward an existing one. Put the copied address alone
   in **To**. Anyone who knows this address can send files for review. Do not
   share it publicly. Automatic forwarding that preserves the original **To**,
   Bcc delivery, Cc and multiple recipients are unsupported.
3. Choose a filename to preview it. Check only the files you want to share and
   choose **Add to Documents**. The badge counts pending files. Each addition
   becomes a normal, uncategorized document accessible to authorized users in
   this workspace. Filing does not create a bill, expense or ledger entry.
4. **Discard** removes selected private files after confirmation. **Recent**
   shows the outcome of each attachment. Open a filed item there to read the
   shared copy. Use **Retry** if a download or scan could not finish.

To rename your address, click the underlined prefix (initially `docs`). Type
a name such as `invoices`, then press **Enter** or click elsewhere to save.
Press **Escape** to cancel. The random suffix and receiving domain stay the
same. Use the copy icon to update your forwarding rules with the full address.
Mail sent to the old address will no longer arrive.

**Inbox settings** lets you disable the address or generate a replacement.
Disabling stops new intake. Generating a replacement keeps your prefix and
changes the random suffix. Previously received files remain available until
their usual expiry.

## Configure an installation

Leave intake off while deploying the API, workers and webapp. Use the same
server-side configuration on each replica. Never put signing secrets or API
keys in the webapp environment.

### Prepare storage and workers

Configure Bigcapital's private S3-compatible bucket, MariaDB, Redis and platform
SMTP relay. Apply the system and tenant migrations before enabling intake.
From the repository root with Node.js 22, run

```sh
nvm use
pnpm install --frozen-lockfile
pnpm run build:server
pnpm run system:migrate:latest
pnpm --filter @bigcapital/server exec node dist/cli.js tenants:migrate:latest
```

The compiled CLI loads the tenant migrations from the server build. Check that
the system database has a `document_inboxes` table with a 64-character `alias`
column for custom prefixes. Each upgraded tenant should have
`document_inbox_messages` and `document_inbox_files`.

Run a private [ClamAV daemon](https://docs.clamav.net/manual/Installing/Docker.html)
with current signatures. Allow at least 25 MiB for the
[INSTREAM protocol](https://docs.clamav.net/manual/Usage/ClamdProtocol.html)
and scanner file limits. Keep the scanner TCP port off the public internet.
The optional Compose profile starts the daemon with a persistent signature volume.

- For a local API on the host, run
  `docker compose --profile document-inbox up -d clamav` and set
  `DOCUMENT_INBOX_CLAMAV_HOST=127.0.0.1`.
- For the production Compose network, run
  `docker compose -f docker-compose.prod.yml --profile document-inbox up -d clamav`
  and set `DOCUMENT_INBOX_CLAMAV_HOST=clamav`. The production service publishes
  no scanner port. Use a server image containing this feature.

### Connect Resend

1. In Resend, enable receiving for a dedicated subdomain such as
   `inbox.example.com`. Publish the exact MX record shown by Resend and wait for
   verification. Leave your existing corporate mail exchangers alone. See
   [custom receiving domains](https://resend.com/docs/dashboard/receiving/introduction).
2. Create a webhook subscribed to
   [`email.received`](https://resend.com/docs/webhooks/emails/received) at
   `https://YOUR_API_HOST/api/webhooks/resend/document-inbox`. Preserve the
   raw JSON body and the `svix-id`, `svix-timestamp` and `svix-signature` headers
   through your reverse proxy. The endpoint
   [checks the signature and timestamp](https://resend.com/docs/webhooks/verify-webhooks-requests)
   using this webhook's signing secret. Keep server clocks synchronized.
3. Supply a [Full access key](https://resend.com/docs/dashboard/api-keys/permissions)
   for the receiving account. A sending-only key cannot read attachments.
   Prefer a dedicated server secret for rotation. If the inbox key is empty,
   the server uses `RESEND_API_KEY` from the existing
   [mail sender settings](mail-senders.md).
4. Set the following values in the root `.env` or deployment secret manager.
   Replace the example domain and both placeholder secrets. Use a bare domain
   without a scheme, address or leading `@`. Restart the API and workers.

```dotenv
DOCUMENT_INBOX_DOMAIN=inbox.example.com
DOCUMENT_INBOX_WEBHOOK_SECRET=whsec_REPLACE_ME
DOCUMENT_INBOX_RESEND_API_KEY=re_REPLACE_ME
DOCUMENT_INBOX_CLAMAV_HOST=clamav
DOCUMENT_INBOX_CLAMAV_PORT=3310
DOCUMENT_INBOX_ENABLED=true
DOCUMENT_INBOX_AUTO_FILE_ENABLED=false
```

A new installation hides the inbox until enabled and configured. The address
in **To** must match one active alias. Bigcapital never selects a workspace from
a sender address, a client tenant header or Resend's `received_for` field. The
[field comes from message headers](https://resend.com/docs/webhooks/emails/received),
so this integration cannot verify the SMTP envelope. A conflicting recipient
on the receiving domain is rejected. Treat the address as a way to deposit
files, never as proof of who sent a message.

## Automatic filing

After testing manual intake, optionally set `DOCUMENT_INBOX_AUTO_FILE_ENABLED=true`
and restart the API and workers. Each user chooses **Inbox settings → Send
verification code**. The platform SMTP relay sends a six-digit code to the
account email. Codes expire after 15 minutes, allow five attempts and can be
requested once per minute. Choose **Review all files first** to turn it off.

Automatic filing requires the same confirmed account address at receipt and
at filing, an exact sender match, a matching recipient, a clean scan and a
[DMARC pass reported by Resend](https://resend.com/docs/api-reference/emails/retrieve-received-email).
DMARC authenticates the domain and cannot identify the individual sender.
Other senders, missing authentication results and repeat attachments stay
private for review. Changing the account email requires confirmation again.
Enabling this option does not file earlier receipts.

## Limits, retention and recovery

| Limit            | Behavior                                                                                                                |
| ---------------- | ----------------------------------------------------------------------------------------------------------------------- |
| Attachment types | Readable PDF, PNG and JPEG with matching extension and media type. Inline images and the email body are ignored.        |
| Per email        | Up to 10 non-inline attachments and 25 MiB of decoded files, subject to provider limits. Blocked items show a reason.   |
| Hourly intake    | 60 messages per inbox and 600 per workspace. Excess messages are acknowledged and ignored.                              |
| Private storage  | 250 MiB per inbox and 2 GiB per workspace. Discard or file existing items, then resend any blocked files.               |
| Review           | Up to 50 files per action. Each file succeeds independently.                                                            |
| Retention        | Pending files and receipt history expire 30 days after receipt. Filed documents follow the regular Documents lifecycle. |

The `document-inbox` BullMQ queue carries internal IDs only. It retrieves
[fresh attachment links](https://resend.com/docs/dashboard/receiving/attachments)
on retries. Only HTTPS downloads from `cdn.resend.app` are accepted. Allow
outbound HTTPS to that host and `api.resend.com`. The server stores no raw
email body or provider download links. Local discard does not erase the
provider's copy. Check [Resend's retention terms](https://resend.com/docs/knowledge-base/account-quotas-and-limits)
for your account.

Review and automatic filing transfer the private object's key to the shared
document in one tenant transaction. A retried webhook with the same Resend
email ID cannot create a second receipt. An identical file under a different
email ID is flagged within that inbox's retained history.

## Pilot checklist

- Send a synthetic PDF and a PNG from an external sender. Check the workspace,
  private preview and count from two different accounts. File one attachment
  and discard the other. Confirm only the filed one becomes shared.
- Replay the signed delivery from Resend and check there is still one receipt.
  Unknown, disabled, expired and ambiguous recipients return the same success
  response. A successful webhook alone does not prove delivery to the inbox.
- Test automatic filing from the confirmed address. Resend the same file and
  confirm the duplicate waits for review. Disable the address, replace it,
  and verify the earlier address no longer accepts new deliveries.
- Check the queue for delayed or failing jobs. Download, scan or storage
  failures retry up to five attempts with exponential backoff. A scanner outage
  never enables preview. Fix the failing dependency before using **Retry**.
- Maintenance runs every 15 minutes to recover stale processing, retry
  deletion and expire receipts. A daily pass includes workspaces whose last
  inbox owner was removed. Monitor maintenance failures and queue age.
- To pause new mail, set `DOCUMENT_INBOX_ENABLED=false` across replicas and
  restart them. Retain the other configuration for existing files, queued
  processing and cleanup. Mail received while paused is acknowledged and
  ignored. Ask senders to resend it after intake resumes.
