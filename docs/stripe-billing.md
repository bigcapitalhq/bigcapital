# Stripe Billing (Bigcapital Cloud)

Bigcapital Cloud uses Stripe Billing for organization subscriptions. Set
`DEPLOYMENT_MODE=CLOUD` on Bigcapital-operated servers and migration jobs,
including existing Cloud installations before upgrading. Stripe credentials
alone no longer select Cloud mode.

The default is `SELF_HOSTED`. The Billing page is available only on Cloud.

## Self-hosted Enterprise licenses

One license covers every existing and future organization on the server.
A user who can edit preferences can enter the key in **Preferences → Enterprise**
from any organization. Each organization keeps its own feature switches in
**Preferences → Features**. The server rejects attempts to replace an active
license with a different key.

The system migration creates an empty license table. The first successful
activation stores the encrypted key under the unique slug `primary`.
Run the system migrations before activation. Servers that ran the earlier
single-row migration keep their encrypted key. If you used the earlier
organization-scoped prototype, enter the server key once. The server ignores
old organization keys and activation flags. Encryption uses a key derived
from `APP_JWT_SECRET`. Rotating that secret requires re-entering the license.

The server sends the trimmed key (1–256 characters) as `{ "licenseKey": "…" }`
to `https://license.bigcapital.app/api/license/validate` over HTTPS. The
endpoint is fixed in the server source. Environment variables cannot
redirect license keys to another server. Bigcapital uses only the boolean
`valid` result. Its own feature catalog and each organization's switches
determine feature access independently of the returned `features` list.

Each self-hosted server process keeps one validation result in memory.
It starts with Enterprise locked, checks the saved key at startup, and checks
again at the start of each hour (UTC). Cloud skips these checks.

An inactive result locks Enterprise features while preserving the switches
in **Preferences → Features**. The next successful check restores access
after renewal. Timeouts, HTTP errors and malformed replies preserve the last
confirmed result for the lifetime of the process. After a restart, Enterprise
stays locked until the server can confirm the key.

For local Playwright tests, build the server and start it from `packages/server`
with `node --require ../../e2e/mock-licensing.cjs dist/main` against a test database.
This simulates Bigcapital Licensing only in the test process.

## How Cloud billing works

- A Cloud organization gets a Stripe Customer lazily when it starts checkout.
- New Cloud organizations and workspaces can complete onboarding, read their
  data, and open **Preferences → Billing** to subscribe. Until a paid
  subscription is active, protected writes return
  `ORGANIZATION.SUBSCRIPTION.INACTIVE`. Authentication, onboarding, billing,
  and webhook routes remain available.
- Controllers can declare plan-level access with
  `@RequireSubscriptionFeature(SubscriptionFeature.X)`. The Go plan grants
  every feature. Legacy plans use the plan family catalog. The guard accepts
  options such as `allowSelfHosted`, `writeOnly`, `allowInactive`, and
  `allowPlans`.
- The initial subscription uses **Stripe Checkout** (hosted).
- Plan changes, cancellation, and resume are handled by the API.
- Payment methods, billing details, and invoices are available through the
  **Stripe Customer Portal**.
- Stripe webhooks are the source of truth and sync into the existing
  `subscription_plans` / `subscription_plan_subscriptions` system tables.

## Environment variables

Bigcapital Cloud requires both billing credentials for Stripe checkout and webhooks.

```dotenv
DEPLOYMENT_MODE=CLOUD

# Starts with "sk_".
STRIPE_BILLING_SECRET_KEY=sk_live_...

# From the Stripe webhook endpoint configuration.
STRIPE_BILLING_WEBHOOK_SECRET=whsec_...

# Optional Customer Portal configuration (bpc_...).
STRIPE_BILLING_PORTAL_CONFIGURATION_ID=

# Optional overrides. Default to ${BASE_URL}/preferences/billing
# STRIPE_BILLING_SUCCESS_URL=
# STRIPE_BILLING_CANCEL_URL=
```

## Database

Run the system migrations:

```bash
pnpm run build:server
pnpm run system:migrate:latest
```

The migrations add:

- `tenants.stripe_customer_id`
- Stripe product/price columns and plan metadata on `subscription_plans`
- Stripe subscription state on `subscription_plan_subscriptions`
- `stripe_webhook_events` for idempotent webhook handling

Pass `DEPLOYMENT_MODE=CLOUD` to the Cloud migration container.

## Provisioning plans in Stripe

Plan products and prices are created lazily before checkout. To provision the
whole catalog ahead of time:

```bash
pnpm run stripe:sync-plans
```

The command creates one Stripe product per plan family and one recurring price
per billing interval, then stores the ids in `subscription_plans`.

## Legacy Lemon Squeezy subscriptions

Existing Lemon Squeezy subscriptions are kept in the database and remain
active until they expire, but they are no longer manageable from the Billing
page. Migrate any remaining Lemon subscribers to Stripe manually before their
current period ends.

## Stripe webhook

Create a webhook endpoint pointing to:

```
https://your-domain/api/webhooks/stripe-billing
```

Subscribe to:

- `checkout.session.completed`
- `customer.subscription.created`
- `customer.subscription.updated`
- `customer.subscription.deleted`
- `invoice.paid`
- `invoice.payment_failed`

Use the signing secret as `STRIPE_BILLING_WEBHOOK_SECRET`.

## Stripe Customer Portal

Configure the portal in the Stripe Dashboard:

- Enable payment method updates.
- Enable invoice history.
- Enable billing address / tax id updates if needed.
- Plan switching is optional; the Billing page also supports in-app plan changes.

If you use a non-default portal configuration, set
`STRIPE_BILLING_PORTAL_CONFIGURATION_ID`.

## Local development

Use Stripe test keys and forward webhooks:

```bash
stripe listen --forward-to localhost:3000/api/webhooks/stripe-billing
```

Set the printed `whsec_...` as `STRIPE_BILLING_WEBHOOK_SECRET`.

## API surface

| Method | Route | Purpose |
|---|---|---|
| `GET` | `/api/subscription` | Current organization subscriptions |
| `GET` | `/api/subscription/plans` | Plan catalog |
| `POST` | `/api/subscription/stripe/checkout_session` | Create Stripe Checkout session |
| `POST` | `/api/subscription/stripe/portal_session` | Create Stripe Customer Portal session |
| `POST` | `/api/subscription/stripe/sync` | Sync a completed Checkout session |
| `POST` | `/api/subscription/change` | Change plan with proration |
| `POST` | `/api/subscription/cancel` | Cancel at period end |
| `POST` | `/api/subscription/resume` | Resume a scheduled cancellation |
| `POST` | `/api/webhooks/stripe-billing` | Stripe webhook receiver |
