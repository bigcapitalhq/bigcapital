# Email documents to Bigcapital

The [setup and rollout guide](document-email-inbox.md) covers the Resend implementation, configuration and delivery limits.

**Proposal.** Give each user a different forwarding address in each workspace.
Start with a private **Received documents** dialog. Once that works reliably,
let users opt in to automatic filing for mail they send themselves.

For example, Maya forwards an invoice and a delivery slip from her phone.
**Received documents (2)** opens both files under one email. She adds the
invoice to her company's Documents and discards the slip. Her teammates with
Documents access can now see the invoice. The email and slip stay private.

## What the user sees

1. Open **Documents → Received documents** beside **Upload documents**.
   Show the workspace name and **Create my address** on first use. Show
   **Copy address** thereafter, even when the inbox is empty. A sample address
   is `docs-k7r4mp2s@inbox.example.com`. Anyone who knows this address can send
   files for review. It gives them no access to the inbox or workspace.
2. Send or forward an email with attachments. The badge counts files waiting
   for review. Group them by email, newest first, with sender, subject, time,
   filename, size and status. Ignore the email body and inline signature images.
3. Preview a file, select one or more, then choose **Add to Documents** or
   **Discard**. Name the destination workspace and explain who will see the files.
   Confirm discards. Leave unselected files and failed submissions in place.
4. Refresh the badge and show newly added files at the top of Documents as
   **Uncategorized**. They support the usual preview, download and linking
   actions. Filing never creates a bill, expense or accounting entry.

### Filing rules

| Incoming file | Review first (default) | Automatically add my files |
| --- | --- | --- |
| Clean attachment from the confirmed account address with passing sender-domain authentication | Wait for review | Add to Documents |
| Other sender, failed or missing authentication, or possible duplicate | Wait for review with a reason | Wait for review with a reason |
| Unsupported, empty, oversized or unsafe file | Show why it was blocked | Show why it was blocked |
| No usable attachments | Show a message in recent activity | Show a message in recent activity |

Show recent outcomes, including automatic additions with a link to the saved
file. Changes to automatic filing apply to new mail only. **Disable address**
stops new deliveries. **Generate new address** invalidates the old address
immediately. Both preserve previously received items and saved documents.

## Implementation sequence

### 1. Verify email routing

- Try [Resend Receiving](https://resend.com/docs/dashboard/receiving/introduction).
  Configure MX records on a dedicated inbound subdomain. Bigcapital already
  supports Resend for [outgoing mail](mail-senders.md). Keep inbound settings
  separate, server-side and disabled until configured. Leave existing mail
  domains alone.
- Before choosing the provider, verify which field identifies the actual SMTP
  recipient for direct, forwarded, Bcc and multiple-recipient mail. A signed
  event alone does not establish this. Resend documents
  [`received_for`](https://resend.com/docs/webhooks/emails/received) as derived
  from message headers. Require a reliable delivery address and reject ambiguous
  routing. If needed, [Amazon SES exposes envelope recipients](https://docs.aws.amazon.com/ses/latest/dg/receiving-email-notifications-contents.html)
  in `receipt.recipients`. Implement one provider for launch.
- Add a system database route for each [workspace membership](../packages/server/src/modules/System/models/UserTenant.model.ts).
  Use a globally unique, random address without user or company identifiers.
  Store the route version, enabled state and filing preference. Revoke it on
  membership removal or workspace deletion. Never reassign an old address.

### 2. Receive attachments privately

- Add a NestJS `DocumentInbox` module. Verify the
  [webhook signature and timestamp](https://resend.com/docs/webhooks/verify-webhooks-requests)
  against the raw body before parsing. Resolve the workspace and owner from
  exactly one active route. Ignore client tenant headers. Acknowledge unknown
  or disabled addresses without revealing membership or downloading anything.
- Before acknowledging delivery, persist one message per inbox and provider
  email ID (`email_id` in Resend) and one item per message and attachment ID.
  Enforce both keys with unique constraints in the tenant database. Store the
  owner, sender, subject, receipt time and filing mode. Omit the email body
  and other recipients. Queue only identifiers in
  BullMQ and recover unqueued work after interruptions. Follow the
  [statement worker](../packages/server/src/modules/BankStatementOCRImport/jobs/BankStatement.processor.ts)
  for restoring the tenant context and checking ownership.
- Fetch bytes through the [provider attachment API](https://resend.com/docs/dashboard/receiving/attachments).
  Refresh expired URLs on retry. Start with PDF, JPEG and PNG, up to 10 files
  and 25 MiB decoded per email, subject to provider limits. Enforce limits
  server-side, sanitize names, validate file contents and scan for malware
  before preview or filing. Retry temporary failures and show **Processing**
  until the scan succeeds or **Failed** with a retry action when attempts run
  out. Handle each attachment independently. Apply [file upload safeguards](https://cheatsheetseries.owasp.org/cheatsheets/File_Upload_Cheat_Sheet.html)
  and cap request rates and storage per inbox and workspace.
- Store clean files once using [private S3 storage](../packages/server/src/modules/S3/S3Storage.service.ts)
  and a generated workspace key. Keep pending records outside `documents`.
  The [document list](../packages/server/src/modules/Attachments/GetAttachment.ts) and
  [download links](../packages/server/src/modules/Attachments/GetAttachmentPresignedUrl.ts)
  are shared across authorized workspace members.

### 3. Ship review and submission

- Under `/api/document-inbox`, provide address setup, settings, rotation,
  paginated items, pending count, private preview, retry and bulk submit/discard.
  Scope every request to the signed-in owner and workspace. Require Attachment
  View and Create. Recheck active membership and permissions in workers and
  before filing. Discard only affects the owner's pending files.
- For each selected file, lock its pending row in a tenant transaction. Extend
  [UploadDocument](../packages/server/src/modules/Attachments/UploadDocument.ts)
  to accept that transaction. Register the existing object, record the resulting
  document ID and transfer storage ownership in the same commit. Return
  a result for each item, including any already filed on an earlier attempt.
  Cleanup must never delete a filed object.
- Regenerate the SDK, add typed queries keyed by workspace **and** user, and
  integrate the dialog into [DocumentsPage](../packages/webapp/src/containers/Documents/DocumentsPage.tsx).
  Share the [preview renderer](../packages/webapp/src/containers/Documents/DocumentPreview.tsx)
  with an owner-only, non-cacheable file endpoint. Refresh on focus and poll
  while processing. Clear private previews and selections on account changes.
- Keep pending files for 30 days by default. Show expiry dates, promptly remove
  discarded files and retry failed cleanup. Minimize retained metadata, keep
  addresses, subjects and download URLs out of logs, and document the provider's
  separate retention policy. Track delivery failures, queue age and cleanup errors.

### 4. Enable automatic filing

Confirm mailbox ownership with a one-time code when enabling the option.
[Signup](../packages/server/src/modules/Auth/commands/AuthSignup.service.ts)
can mark accounts verified when confirmation is disabled. Require an exact
sender match and a provider-reported [DMARC pass](https://resend.com/docs/api-reference/emails/retrieve-received-email)
for each message. DMARC checks the domain. It cannot prove who sent the message.
Use the same submission operation as manual review. Check that automatic filing
was enabled at delivery and is still enabled at submission. If the user changes
email, turn it off until reconfirmed. Compare file hashes within the same inbox
to flag repeat attachments for review, even under a new message ID.

## Release checks

- **Server** — Simulate invalid signatures, replayed events, expired links,
  mixed attachments, scanner outages and concurrent submit, discard and expiry.
  A delivery retry or double click must produce at most one document per item.
- **Isolation** — Test two people in one workspace and one person in two
  workspaces. Check counts, previews, direct file access, revoked permissions,
  old addresses and removal while a job is queued.
- **Webapp** — Extend [Documents Playwright coverage](../e2e/documents.spec.ts)
  for first use, partial selection, discard, automatic filing and workspace
  switching. Keep existing drag-and-drop, preview and bulk actions working.
- **Pilot** — Use a test domain and synthetic receipts to verify real delivery,
  private storage and cleanup. Enable review first. Turn on automatic filing
  separately after confirming sender checks and duplicate handling. Keep a
  switch to pause intake while existing items remain reviewable.
