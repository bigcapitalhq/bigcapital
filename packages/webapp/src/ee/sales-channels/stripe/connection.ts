import type { ApiFetcher, components } from '@bigcapital/sdk-ts';

export type StripeConnectionAction = {
  type: 'connect';
} & components['schemas']['ConnectStripeChannelDto'];

/** Sends the restricted key only to the authenticated sales channel endpoint. */
export function connectStripe(
  api: ApiFetcher,
  { version, restrictedKey }: StripeConnectionAction,
) {
  return api.path('/api/sales-channels/stripe/connect').method('post').create()(
    { version, restrictedKey },
  );
}

/** Restricts payment links to the verified account and mode on the Stripe Dashboard. */
export function stripePaymentUrl(storeUrl: string, transactionId: string) {
  if (
    /^https:\/\/dashboard\.stripe\.com\/acct_[a-zA-Z0-9]+(?:\/test)?$/.test(
      storeUrl,
    ) &&
    /^pi_[a-zA-Z0-9]+$/.test(transactionId)
  )
    return storeUrl + '/payments/' + transactionId;
}
