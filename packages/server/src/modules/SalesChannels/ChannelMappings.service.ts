import { Injectable } from '@nestjs/common';
import type { Knex } from 'knex';
import { Model } from 'objection';
import { Features } from '@/common/types/Features';
import { ACCOUNT_TYPE } from '@/constants/accounts';
import { Account } from '../Accounts/models/Account.model';
import { Branch } from '../Branches/models/Branch.model';
import { Contact } from '../Contacts/models/Contact';
import { FeaturesManager } from '../Features/FeaturesManager';
import { TaxRateModel } from '../TaxRates/models/TaxRate.model';
import { TenancyContext } from '../Tenancy/TenancyContext.service';
import { currencyDecimals } from './ChannelMoney';
import { acceptsPaymentAccount } from './ChannelPayments';
import type { ChannelMappingsDto } from './SalesChannel.dto';
import type { ChannelContext } from './ChannelOrderPreview';
import type { SalesChannelProvider } from './models/SalesChannel';

/** Reads the actual tax precision while older tenant databases await migration. */
class InvoiceTaxColumn extends Model {
  numericScale: number;

  /** Identifies MariaDB's read-only column metadata. */
  static get tableName() {
    return 'information_schema.columns';
  }
}

@Injectable()
export class ChannelMappingsService {
  /** Resolves every mapping inside the current tenant, including after settings change. */
  constructor(
    private readonly tenancy: TenancyContext,
    private readonly features: FeaturesManager,
  ) {}

  /** Validates the selected native entities and returns the active tax rates for the preview. */
  async resolve(
    db: Knex,
    mappings?: ChannelMappingsDto,
    provider: SalesChannelProvider = 'woocommerce',
  ): Promise<ChannelContext> {
    const metadata = await this.tenancy.getTenantMetadata();
    const currency = metadata.baseCurrency;
    const timezone = metadata.timezone || 'UTC';
    const rates = new Map<number, number>();
    const mappingIssues: string[] = [];
    const context: ChannelContext = {
      provider,
      currency,
      timezone,
      rates,
      mappingIssues,
      mappings,
    };
    if (!mappings) return context;

    const customer = await Contact.query(db)
      .where({
        id: mappings.customerId,
        contactService: 'customer',
        active: true,
        currencyCode: currency,
      })
      .select('id')
      .first();
    if (!customer)
      mappingIssues.push('Select an active customer in the base currency.');
    const branches = await this.features.accessible(Features.BRANCHES);
    if (
      branches &&
      (!mappings.branchId ||
        !(await Branch.query(db).select('id').findById(mappings.branchId)))
    ) {
      mappingIssues.push('Select the branch for this store.');
    }
    if (!branches && mappings.branchId)
      mappingIssues.push(
        'Clear the branch mapping while branches are disabled.',
      );

    const incomeIds = new Set([
      mappings.salesAccountId,
      mappings.shippingAccountId,
      mappings.feeAccountId,
    ]);
    const methods = new Set<string>();
    const clearingMethods = new Map<number, string>();
    for (const gateway of mappings.gateways) {
      clearingMethods.set(gateway.clearingAccountId, gateway.method);
      methods.add(gateway.method);
    }
    if (
      methods.size !== mappings.gateways.length ||
      clearingMethods.size !== methods.size
    ) {
      mappingIssues.push(
        'Select a distinct payment method and clearing account for each mapping.',
      );
    }
    const shopify = provider === 'shopify';
    if (shopify && (methods.size !== 1 || !methods.has('shopify_payments')))
      mappingIssues.push(
        'Select a bank clearing account for Shopify Payments.',
      );
    const accounts = await Account.query(db)
      .whereIn('id', [...incomeIds, ...clearingMethods.keys()])
      .where({ active: true, currencyCode: currency })
      .select('id', 'accountType');
    for (const account of accounts) {
      const method = clearingMethods.get(account.id);
      if (method && acceptsPaymentAccount(method, account.accountType))
        clearingMethods.delete(account.id);
      if (
        [ACCOUNT_TYPE.INCOME, ACCOUNT_TYPE.OTHER_INCOME].includes(
          account.accountType,
        )
      )
        incomeIds.delete(account.id);
    }
    if (incomeIds.size || clearingMethods.size)
      mappingIssues.push(
        shopify
          ? 'Select active income and bank accounts in the base currency.'
          : 'Select active income and bank accounts in the base currency. Cash on delivery also accepts a cash account.',
      );

    const sourceIds = new Set<string>();
    const taxIds = new Set<number>();
    const taxKey = shopify ? /^s[a-f0-9]{32}$/ : /^[1-9]\d{0,15}$/;
    for (const rate of mappings.taxes) {
      if (!taxKey.test(rate.rateId))
        mappingIssues.push('Select a tax rate from the current sales channel.');
      sourceIds.add(rate.rateId);
      taxIds.add(rate.taxRateId);
    }
    if (sourceIds.size !== mappings.taxes.length)
      mappingIssues.push('Map each store tax rate only once.');
    if (taxIds.size) {
      // Older workspaces can still post sales whose tax fits their existing column.
      if (currencyDecimals(currency) > 2) {
        const taxColumn = await InvoiceTaxColumn.query(db)
          .where({
            tableSchema: db.client.config.connection.database,
            tableName: 'SALES_INVOICES',
            columnName: 'TAX_AMOUNT_WITHHELD',
          })
          .select('numericScale')
          .first();
        context.invoiceTaxDecimals = Number(taxColumn?.numericScale ?? 2);
      }
      const taxes = await TaxRateModel.query(db)
        .whereIn('id', [...taxIds])
        .where({ active: true, isCompound: false })
        .whereNull('deletedAt')
        .select('id', 'rate');
      for (const row of taxes) rates.set(row.id, Number(row.rate));
      if (
        rates.size !== taxIds.size ||
        !(await this.features.accessible(Features.SALES_TAX))
      ) {
        mappingIssues.push(
          'Enable sales tax and map active, non-compound tax rates.',
        );
      }
    }
    return context;
  }
}
