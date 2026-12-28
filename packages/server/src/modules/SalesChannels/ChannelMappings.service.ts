import type { ChannelRules } from './ChannelConnector';
import { Inject, Injectable } from '@nestjs/common';
import type { Knex } from 'knex';
import type { TenantModelProxy } from '@/modules/System/models/TenantBaseModel';
import { Features } from '@/common/types/Features';
import { ACCOUNT_TYPE } from '@/constants/accounts';
import { DatabaseColumn } from '@/models/DatabaseColumn';
import { Account } from '../Accounts/models/Account.model';
import { Branch } from '../Branches/models/Branch.model';
import { Customer } from '../Customers/models/Customer';
import { FeaturesManager } from '../Features/FeaturesManager';
import { SaleInvoice } from '../SaleInvoices/models/SaleInvoice';
import { TaxRateModel } from '../TaxRates/models/TaxRate.model';
import { TenancyContext } from '../Tenancy/TenancyContext.service';
import { currencyDecimals } from './ChannelMoney';
import { channelGatewayId, validChannelExternalId } from './ChannelIdentifiers';
import { acceptsPaymentAccount } from './ChannelPayments';
import type { ChannelMappingsDto } from './SalesChannel.dto';
import type { ChannelContext } from './ChannelOrderPreview';

@Injectable()
export class ChannelMappingsService {
  /**
   * Resolves every mapping inside the current tenant, including after settings change.
   */
  constructor(
    private readonly tenancy: TenancyContext,
    private readonly features: FeaturesManager,

    @Inject(Customer.name)
    private readonly customerModel: TenantModelProxy<typeof Customer>,

    @Inject(Branch.name)
    private readonly branchModel: TenantModelProxy<typeof Branch>,

    @Inject(Account.name)
    private readonly accountModel: TenantModelProxy<typeof Account>,

    @Inject(TaxRateModel.name)
    private readonly taxRateModel: TenantModelProxy<typeof TaxRateModel>,

    @Inject(SaleInvoice.name)
    private readonly saleInvoiceModel: TenantModelProxy<typeof SaleInvoice>,

    @Inject(DatabaseColumn.name)
    private readonly databaseColumnModel: TenantModelProxy<
      typeof DatabaseColumn
    >,
  ) {}

  /**
   * Reads the organization settings that determine whether a reviewed order is current.
   */
  async organizationSettings() {
    const { baseCurrency, timezone } = await this.tenancy.getTenantMetadata();
    return { currency: baseCurrency, timezone: timezone || 'UTC' };
  }

  /**
   * Validates the selected native entities and returns the active tax rates for the preview.
   */
  async resolve(
    mappings: ChannelMappingsDto | undefined,
    rules: ChannelRules,
    trx?: Knex.Transaction,
  ): Promise<ChannelContext> {
    const { currency, timezone } = await this.organizationSettings();
    const rates = new Map<number, number>();
    const mappingIssues: string[] = [];
    const context: ChannelContext = {
      rules,
      currency,
      timezone,
      rates,
      mappingIssues,
      mappings,
    };
    if (!mappings) return context;

    const customer = await this.customerModel()
      .query(trx)
      .select('id')
      .findOne({
        id: mappings.customerId,
        active: true,
        currencyCode: currency,
      });
    if (!customer)
      mappingIssues.push('Select an active customer in the base currency.');
    const branches = await this.features.accessible(Features.BRANCHES);
    if (
      branches &&
      (!mappings.branchId ||
        !(await this.branchModel()
          .query(trx)
          .select('id')
          .findById(mappings.branchId)))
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
      if (
        !channelGatewayId.test(gateway.method) ||
        !rules.gatewayKey.test(gateway.method)
      )
        mappingIssues.push(
          'Select a payment method from the current sales channel.',
        );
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
    const accounts = await this.accountModel()
      .query(trx)
      .findByIds([...incomeIds, ...clearingMethods.keys()])
      .where({ active: true, currencyCode: currency })
      .select('id', 'accountType');
    for (const account of accounts) {
      const method = clearingMethods.get(account.id);
      // Unknown gateways may be mapped to a bank, but their orders still require review.
      const kind = rules.paymentMethods.get(method)?.kind ?? 'clearing';
      if (method && acceptsPaymentAccount(kind, account.accountType))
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
        'Select active income and bank accounts in the base currency. Cash on delivery also accepts a cash account.',
      );

    const sourceIds = new Set<string>();
    const taxIds = new Set<number>();
    for (const rate of mappings.taxes) {
      if (!validChannelExternalId(rate.rateId, rules.taxKey))
        mappingIssues.push('Select a tax rate from the current sales channel.');
      sourceIds.add(rate.rateId);
      taxIds.add(rate.taxRateId);
    }
    if (sourceIds.size !== mappings.taxes.length)
      mappingIssues.push('Map each store tax rate only once.');
    if (taxIds.size) {
      // Older workspaces can still post sales whose tax fits their existing column.
      if (currencyDecimals(currency) > 2) {
        const taxColumn = await this.databaseColumnModel().findColumn(
          this.saleInvoiceModel(),
          'taxAmountWithheld',
          trx,
        );
        context.invoiceTaxDecimals = Number(taxColumn?.numericScale ?? 2);
      }
      const taxes = await this.taxRateModel()
        .query(trx)
        .findByIds([...taxIds])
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
