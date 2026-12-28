import { z } from 'zod';

export interface WooCommerceWebhooks {
  deliveryUrl: string;
  secret: string;
  ids: Record<'order.created' | 'order.updated', number>;
}

export interface WooCommerceCredentials {
  consumerKey: string;
  consumerSecret: string;
  signed?: true;
  webhooks?: WooCommerceWebhooks;
}

const identifier = z.number().int().positive().safe();
const optionalId = z.number().int().nonnegative().safe();
const amount = z.string().regex(/^-?\d+(\.\d+)?$/);

// Keep the catalog lookup independent of order validation and financial fingerprints.
export const wooProductSchema = z.object({
  id: identifier,
  name: z.string(),
  sku: z.string(),
  price: amount.or(z.literal('')),
  description: z.string(),
  short_description: z.string(),
  parent_id: optionalId,
});

const line = z.object({
  id: identifier,
  total: amount,
  total_tax: amount,
  taxes: z.array(
    z.object({
      id: identifier,
      total: amount,
      // Shipping and fee taxes can have an empty subtotal in WooCommerce.
      subtotal: amount.or(z.literal('')).optional(),
    }),
  ),
});

// Strip unrelated order metadata, unrequested customer PII and plugin fields at the boundary.
const entries = {
  line_items: z.array(
    line.extend({
      name: z.string(),
      sku: z.string().nullish(),
      product_id: optionalId,
      variation_id: optionalId,
      quantity: z.number().finite(),
      subtotal: amount,
      subtotal_tax: amount,
    }),
  ),
  shipping_lines: z.array(
    line.extend({ method_title: z.string(), method_id: z.string() }),
  ),
  fee_lines: z.array(line.extend({ name: z.string() })),
  tax_lines: z.array(
    z.object({
      id: identifier,
      rate_id: identifier,
      label: z.string(),
      rate_percent: z.number().finite().nullish(),
      compound: z.boolean(),
      tax_total: amount,
      shipping_tax_total: amount,
    }),
  ),
};

export const wooOrderSchema = z.object({
  id: identifier,
  number: z.string(),
  status: z.string(),
  currency: z.string(),
  customer_id: optionalId,
  date_created_gmt: z.string(),
  date_modified_gmt: z.string(),
  date_paid_gmt: z.string().nullable(),
  date_completed_gmt: z.string().nullable(),
  payment_method: z.string(),
  payment_method_title: z.string(),
  transaction_id: z.string(),
  prices_include_tax: z.boolean(),
  total: amount,
  total_tax: amount,
  discount_total: amount,
  shipping_total: amount,
  shipping_tax: amount,
  ...entries,
  coupon_lines: z.array(
    z.object({ id: identifier, code: z.string(), discount: amount }),
  ),
  refunds: z.array(z.object({ id: identifier, total: amount })),
});

// Malformed optional contact data must not prevent an otherwise valid order from syncing.
// Tenant contact columns hold up to 255 characters in three-byte UTF-8.
const contactField = z
  .string()
  .trim()
  .max(255)
  .regex(/^[^\u{10000}-\u{10ffff}]*$/u)
  .optional()
  .catch(undefined);
const address = z.object({
  address_1: contactField,
  address_2: contactField,
  city: contactField,
  state: contactField,
  postcode: contactField,
  country: contactField,
  phone: contactField,
  email: contactField,
});

// Request only these additional fields when the store has opted into customer tracking.
export const wooCustomerOrderSchema = wooOrderSchema.extend({
  billing: address
    .extend({
      first_name: contactField,
      last_name: contactField,
      company: contactField,
    })
    .optional()
    .catch(undefined),
  shipping: address.optional().catch(undefined),
});

// WooCommerce gives each refund line a new ID and stores the original ID here.
const refundItem = {
  meta_data: z
    .array(z.object({ key: z.string(), value: z.unknown() }))
    .transform(
      /**
       * Discard copied product metadata, including any personal information.
       */
      (metadata) =>
        metadata.filter(
          /**
           * Keep only the link to the original order item.
           */
          (entry) => entry.key === '_refunded_item_id',
        ),
    )
    .optional(),
};

export const wooRefundSchema = z.object({
  id: identifier,
  parent_id: identifier,
  date_created_gmt: z.string(),
  amount,
  refunded_payment: z.boolean(),
  line_items: z.array(entries.line_items.element.extend(refundItem)),
  shipping_lines: z
    .array(entries.shipping_lines.element.extend(refundItem))
    .optional(),
  fee_lines: z.array(entries.fee_lines.element.extend(refundItem)).optional(),
  tax_lines: entries.tax_lines.optional(),
});

export type WooOrder = z.infer<typeof wooCustomerOrderSchema>;
export type WooRefund = z.infer<typeof wooRefundSchema>;
export type WooProduct = z.infer<typeof wooProductSchema>;
