# Send customer email from an organization’s domain

To receive files by email, see [Receive documents by email](document-email-inbox.md).

Each organization can verify multiple addresses, group them by domain and choose a primary sender. Invoices (including recurring invoices), estimates, receipts, payment confirmations and credit notes use that sender by default. The **From** menu also offers the platform address and any other verified senders in the organization.

## Configure the installation

1. Keep the platform SMTP relay and `MAIL_FROM_ADDRESS` configured. Bigcapital uses them for account emails, mailbox verification codes and fallback delivery.
2. Set `RESEND_API_KEY` in the server environment (the root `.env` for local development). Use a full-access key for a Resend account with capacity for the organizations’ domains. The API and mail workers must use the same account. Keep the key out of webapp settings. Leaving it blank disables custom sending.
3. Allow outbound HTTPS to `api.resend.com` and [Resend SMTP](https://resend.com/docs/send-with-smtp) over TLS on port 465.
4. From the repository root, build the server and migrate tenant databases before restarting the API and workers.

```sh
nvm use
pnpm run build:server
pnpm run tenants:migrate:latest
```

## Connect a sender

1. With permission to edit preferences, open **Preferences → Email senders** and choose **Add sender**. Enter a display name and an address on a domain you control. The platform sender’s domain is reserved.
2. Enter the six-digit code sent to the mailbox. It expires after 15 minutes or five unsuccessful attempts. You can request a replacement after one minute.
3. Select **Authenticate domain**. Add the displayed records at your DNS provider, including any MX priority. Use the exact hosts and values for this domain. Check whether your DNS provider appends the domain to host names. See [Resend’s DNS guide](https://resend.com/docs/dashboard/domains/manage-domains).
4. Choose **Verify records**. [Verification is asynchronous](https://resend.com/docs/api-reference/domains/verify-domain). If it remains pending, open **DNS records** and select **Check status** after the DNS changes propagate. Repeat until the domain is verified.
5. Verify each additional mailbox separately. Select **Make primary** to change the default. To change an email address, add and verify the replacement before removing the old one.

## Delivery and cleanup

The worker checks the chosen address in the current organization and confirms the domain with Resend before submitting custom mail. If it cannot confirm eligibility, it uses platform SMTP. If a custom SMTP submission fails, Bigcapital reports the failure without immediately resending through another relay, which could duplicate the message. Sending a document requires permission to edit it.

**Disconnect domain** removes the registration from Resend and keeps the verified inboxes. Removing the last sender also releases the registration. Remove obsolete DNS records at your DNS provider. If Resend already has a registration, Bigcapital will never claim it for another organization. Use a separate subdomain with its own working mailbox or ask the administrator to resolve the conflict.

Workspace deletion attempts to release all registrations before dropping the tenant database. If Resend is unavailable, check the worker logs for the affected domain IDs and remove those registrations manually in Resend.
