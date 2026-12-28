import type { Knex } from 'knex';
import type { SalesChannelProvider } from '@/modules/SalesChannels/models/SalesChannel';
import { isMissingChannelSchema } from '@/modules/SalesChannels/utils/isMissingChannelSchema';
import type { SalesChannelRecord } from '@/modules/SalesChannels/models/SalesChannelRecord';
import type { TenantModelProxy } from '@/modules/System/models/TenantBaseModel';
import type { SaleInvoiceResponseDto } from '../dtos/SaleInvoiceResponse.dto';

type Invoice = Pick<SaleInvoiceResponseDto, 'id' | 'salesChannelProvider'>;

/**
 * Adds the original posting channel to an invoice or page, even after a store disconnects.
 */
export async function attachInvoiceSalesChannels(
  salesChannelRecordModel: TenantModelProxy<typeof SalesChannelRecord>,
  invoices: Invoice[],
  trx?: Knex.Transaction,
) {
  if (!invoices.length) return;

  const ids = invoices.map(
    /**
     * Limit the lookup to the invoices already visible to this user.
     */
    (invoice) => invoice.id,
  );
  const providers = new Map<number, string>();
  try {
    const links = await salesChannelRecordModel()
      .query(trx)
      .alias('r')
      .joinRelated('channel')
      .whereIn('r.invoiceId', ids)
      .select('r.invoiceId', 'channel.provider')
      .castTo<{ invoiceId: number; provider: SalesChannelProvider }[]>();
    for (const link of links) providers.set(link.invoiceId, link.provider);
  } catch (error) {
    // Keep invoice reads available to tenants awaiting the sales channels migration.
    if (isMissingChannelSchema(error)) return;
    throw error;
  }

  for (const invoice of invoices) {
    const provider = providers.get(invoice.id);
    if (provider) invoice.salesChannelProvider = provider;
  }
}
