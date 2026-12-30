import { isEmail } from 'class-validator';
import type { ChannelCustomer } from '@/modules/SalesChannels/ChannelOrderPreview';
import type { WooOrder } from '../types/WooCommerce.types';

/**
 * Use the same email validation as the native customer form.
 */
function contactEmail(value?: string): string | undefined {
  const email = value?.trim();
  return email && isEmail(email) ? email : undefined;
}

/**
 * Identify the buyer from billing details without treating a shipping recipient as the customer.
 */
export function wooOrderCustomer({
  customer_id,
  billing,
  shipping,
}: Pick<WooOrder, 'customer_id' | 'billing' | 'shipping'>):
  | ChannelCustomer
  | undefined {
  const externalId = customer_id ? String(customer_id) : undefined;
  const email = contactEmail(billing?.email);
  if (!externalId && !email) return;
  const firstName = billing?.first_name?.trim();
  const lastName = billing?.last_name?.trim();
  const companyName = billing?.company?.trim();
  const fullName = [firstName, lastName].filter(Boolean).join(' ');
  const displayName = companyName || fullName || email;
  if (!displayName) return { externalId };
  return {
    externalId,
    details: {
      customerType: companyName ? 'business' : 'individual',
      displayName: displayName.slice(0, 255),
      firstName,
      lastName,
      companyName,
      email,
      workPhone: billing?.phone,
      billingAddress1: billing?.address_1,
      billingAddress2: billing?.address_2,
      billingAddressCity: billing?.city,
      billingAddressState: billing?.state,
      billingAddressPostcode: billing?.postcode,
      billingAddressCountry: billing?.country,
      billingAddressEmail: email,
      billingAddressPhone: billing?.phone,
      shippingAddress1: shipping?.address_1,
      shippingAddress2: shipping?.address_2,
      shippingAddressCity: shipping?.city,
      shippingAddressState: shipping?.state,
      shippingAddressPostcode: shipping?.postcode,
      shippingAddressCountry: shipping?.country,
      shippingAddressEmail: contactEmail(shipping?.email),
      shippingAddressPhone: shipping?.phone,
    },
  };
}
