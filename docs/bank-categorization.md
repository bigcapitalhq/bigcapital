# Bank transaction suggestions

Suggestions are off by default for each organization. A user who can change preferences can enable **Bank transaction suggestions** in **Preferences → Features**. Bookkeepers need the cashflow View and Create permissions.

## Review a transaction

1. Open a bank account's **Uncategorized** feed and select one imported transaction.
2. Choose **Suggest category** in the Categorize panel. A possible duplicate offers **Review match**. Transactions recognized by bank rules keep their existing rule assignments.
3. Choose **Use suggestion** to fill the category and account, or **Dismiss** to hide the proposal for the current inputs. You can edit the account before saving.
4. Choose **Save** to create the cashflow. The server checks the transaction and account again. If anything relevant changed, review the refreshed transaction.

Manual categorization remains available if the provider is offline or there is no clear choice. Suggestions cover other income and other expense only. Imported transactions are never submitted for inference automatically.

## Deployment

Use Node.js 22. From the repository root, build the server and apply the tenant migrations before enabling the feature.

```sh
nvm use
pnpm run build:server
pnpm run tenants:migrate:latest
```

The server uses the existing `OPENAI_API_KEY`, `OPENAI_MODEL` and optional `OPENAI_BASE_URL` in the root environment. Restart the server after changing these values. The homepage chat switch `AI_ASSISTANT_ENABLED` controls chat independently. With no API key configured, the bank feature still checks for matches and can suggest from history.

## How a suggestion is chosen

- The server skips pending, excluded, matched, categorized, zero-value and rule-covered rows. Same-day candidates with the same signed amount go to manual match review.
- History uses up to 250 earlier categorized rows from the same bank account and payment direction. Three or more consistent single-row postings for the normalized merchant can supply a suggestion locally. Grouped and reversed postings do not count. Conflicting decisions block a suggestion.
- With insufficient history, the model can choose a temporary key for an eligible active account or decline. The server checks the key and derives the transaction type from the bank amount. The model has no tools. Requests are capped at 20 per minute per IP, 15 seconds and 512 output tokens. The server skips inference if more than 200 accounts are eligible.

## Data handling

Review your provider's data policy before opting in. The provider receives a shortened, filtered payee or description, payment direction and filtered account names. Filtering removes common identifiers such as email addresses, numeric tokens and links. Free text can still contain personal or sensitive information. Amounts, dates, database IDs and prior bookings remain local. The server requests provider storage to be disabled.

The tenant table `bank_categorization_suggestions` stores the proposed category and account, a fingerprint of the inputs, history count or model version, timestamps and review outcome. Dismissals and saved reviews record the reviewing user. Saved reviews record the final account. Deleting the feed row removes its suggestions. The bank feature does not create chat messages or bank rules.
