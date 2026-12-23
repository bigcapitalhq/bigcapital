import type { Knex } from 'knex';
import type { SaleInvoiceResponseDto } from '../dtos/SaleInvoiceResponse.dto';

type Invoice = Pick<SaleInvoiceResponseDto, 'id' | 'salesChannelProvider'>;

/** Adds the original posting channel to an invoice or page, even after a store disconnects. */
export async function attachInvoiceSalesChannels(
  db: Knex,
  invoices: Invoice[],
) {
  if (!invoices.length) return;

  const ids = invoices.map(
    /** Limit the lookup to the invoices already visible to this user. */
    (invoice) => invoice.id,
  );
  const providers = new Map<number, string>();
  try {
    const links = await db('sales_channel_records as r')
      .join('sales_channels as c', 'c.id', 'r.channelId')
      .whereIn('r.invoiceId', ids)
      .select('r.invoiceId', 'c.provider');
    for (const link of links) providers.set(link.invoiceId, link.provider);
  } catch (error) {
    // Keep invoice reads available to tenants awaiting the sales channels migration.
    if (error.code === 'ER_NO_SUCH_TABLE') return;
    throw error;
  }

  for (const invoice of invoices) {
    const provider = providers.get(invoice.id);
    if (provider) invoice.salesChannelProvider = provider;
  }
}
