import type { Ability } from '@casl/ability';
import { Inject, Injectable } from '@nestjs/common';
import type { Knex } from 'knex';
import { ACCOUNT_TYPE } from '@/constants/accounts';
import { AccountAction } from '@/modules/Accounts/Accounts.types';
import { CreateAccountService } from '@/modules/Accounts/CreateAccount.service';
import { Account } from '@/modules/Accounts/models/Account.model';
import { CreateCustomer } from '@/modules/Customers/commands/CreateCustomer.service';
import { Customer } from '@/modules/Customers/models/Customer';
import { CustomerAction } from '@/modules/Customers/types/Customers.types';
import { AbilitySubject } from '@/modules/Roles/Roles.types';
import type { ChannelMappingsDto } from '@/modules/SalesChannels/SalesChannel.dto';
import { Setting } from '@/modules/Settings/models/Setting';
import type { TenantModelProxy } from '@/modules/System/models/TenantBaseModel';

/** Identifies the customer and income accounts shared by stores of one provider. */
export interface ChannelDefaultNames {
  readonly customer: string;
  readonly sales: string;
  readonly shipping: string;
  readonly fee: string;
}

interface IncomeAccount {
  readonly name: string;
  readonly id?: number;
}

interface CreationContext {
  readonly trx: Knex.Transaction;
  readonly currencyCode: string;
  readonly names: ChannelDefaultNames;
}

@Injectable()
export class ChannelDefaultMappingsService {
  /**
   * Uses the native creation commands so defaults follow workspace settings and events.
   */
  constructor(
    private readonly customers: CreateCustomer,
    private readonly accounts: CreateAccountService,

    @Inject(Account.name)
    private readonly accountModel: TenantModelProxy<typeof Account>,

    @Inject(Customer.name)
    private readonly customerModel: TenantModelProxy<typeof Customer>,

    @Inject(Setting.name)
    private readonly settingModel: TenantModelProxy<typeof Setting>,
  ) {}

  /**
   * Shares compatible defaults across stores and leaves unsafe or unauthorized matches for manual setup.
   */
  async create(
    trx: Knex.Transaction,
    currencyCode: string,
    ability: Ability,
    names: ChannelDefaultNames,
  ): Promise<Omit<ChannelMappingsDto, 'version'> | null> {
    if (!(await this.lockWorkspace(trx))) return null;

    const context = { trx, currencyCode, names };
    const defaults = await this.prepareDefaults(context, ability);
    if (!defaults) return null;

    const { customer, income } = defaults;
    return {
      customerId: await this.resolveCustomerId(customer, context),
      salesAccountId: await this.resolveIncomeId(income.sales, context),
      shippingAccountId: await this.resolveIncomeId(income.shipping, context),
      feeAccountId: await this.resolveIncomeId(income.fee, context),
      gateways: [],
      taxes: [],
      confirmNonInventory: false,
    };
  }

  /**
   * Locks the workspace's settings row for the duration of the connection transaction.
   */
  private async lockWorkspace(trx: Knex.Transaction) {
    // Names are not unique in the database. Serialize first connections before reading either list.
    const lock = await this.settingModel()
      .query(trx)
      .select('id')
      .findOne({ group: 'organization', key: 'accounting_basis' })
      .forUpdate();
    return Boolean(lock);
  }

  /**
   * Checks every match and creation permission before creating any records.
   */
  private async prepareDefaults(
    { trx, currencyCode, names }: CreationContext,
    ability: Ability,
  ) {
    const customers = await this.findStoreCustomers(trx, names.customer);
    if (!this.isValidCustomerMatch(customers, currencyCode)) return null;

    const accounts = await this.loadIncomeAccounts(trx, names);
    if (!this.areCompatibleIncomeAccounts(accounts, currencyCode)) return null;

    const [customer] = customers;
    const income = this.findIncomeAccounts(accounts, names);
    if (
      !income ||
      !this.canCreateMissingDefaults(ability, customer, income.missing)
    )
      return null;

    return { customer, income };
  }

  /**
   * Checks creation permissions only for records missing from the workspace.
   */
  private canCreateMissingDefaults(
    ability: Ability,
    customer: Customer | undefined,
    missing: readonly IncomeAccount[],
  ) {
    if (
      !customer &&
      !ability.can(CustomerAction.Create, AbilitySubject.Customer)
    )
      return false;
    // Reuse existing accounts without requiring permission to create them again.
    return (
      !missing.length ||
      ability.can(AccountAction.CREATE, AbilitySubject.Account)
    );
  }

  /**
   * Fetches up to two matches so duplicate customer names can be detected.
   */
  private findStoreCustomers(trx: Knex.Transaction, customerName: string) {
    return this.customerModel()
      .query(trx)
      .select('id', 'currencyCode', 'active')
      .where({ displayName: customerName })
      .limit(2);
  }

  /**
   * Rejects ambiguous or incompatible store customer matches.
   */
  private isValidCustomerMatch(
    [customer, duplicate]: readonly Customer[],
    currencyCode: string,
  ) {
    if (duplicate) return false;
    return (
      !customer || (customer.active && customer.currencyCode === currencyCode)
    );
  }

  /**
   * Returns the existing store customer ID or creates the default customer.
   */
  private async resolveCustomerId(
    customer: Customer | undefined,
    { trx, currencyCode, names }: CreationContext,
  ) {
    if (customer) return customer.id;
    const buyer = await this.customers.createCustomer(
      { displayName: names.customer, customerType: 'business', currencyCode },
      trx,
    );
    return buyer.id;
  }

  /**
   * Loads the three income defaults in one chart query.
   */
  private loadIncomeAccounts(
    trx: Knex.Transaction,
    names: ChannelDefaultNames,
  ) {
    return this.accountModel()
      .query(trx)
      .select('id', 'name', 'active', 'accountType', 'currencyCode')
      .whereIn('name', [names.sales, names.shipping, names.fee]);
  }

  /**
   * Checks whether the matching accounts are eligible for income mappings.
   */
  private areCompatibleIncomeAccounts(
    accounts: readonly Account[],
    currencyCode: string,
  ) {
    return accounts.every(
      /**
       * Match the income types accepted by the channel mapping form.
       */
      (account) =>
        account.active &&
        account.currencyCode === currencyCode &&
        [ACCOUNT_TYPE.INCOME, ACCOUNT_TYPE.OTHER_INCOME].includes(
          account.accountType,
        ),
    );
  }

  /**
   * Matches each income account by name and rejects ambiguous rows.
   */
  private findIncomeAccounts(
    accounts: readonly Account[],
    names: ChannelDefaultNames,
  ) {
    // Find the account for merchandise sales.
    const sales = this.findIncomeAccount(accounts, names.sales);
    // Find the account for shipping charges.
    const shipping = this.findIncomeAccount(accounts, names.shipping);
    // Find the account for fees charged to customers.
    const fee = this.findIncomeAccount(accounts, names.fee);
    const defaults = [sales, shipping, fee];
    const missing = defaults.filter(
      /**
       * Check creation permissions only for missing accounts.
       */
      (account) => account.id === undefined,
    );
    // Count each configured name once so duplicate rows cannot be silently selected.
    if (defaults.length - missing.length !== accounts.length) return null;

    return { sales, shipping, fee, missing };
  }

  /**
   * Matches chart names case-insensitively and keeps the default name for creation.
   */
  private findIncomeAccount(
    accounts: readonly Account[],
    name: string,
  ): IncomeAccount {
    const match = accounts.find(
      /**
       * Match the case-insensitive names used by the chart.
       */
      (account) => account.name.trim().toLowerCase() === name.toLowerCase(),
    );
    return { name, id: match?.id };
  }

  /**
   * Creates missing defaults without codes even when manual account entry requires one.
   */
  private async resolveIncomeId(
    { name, id }: IncomeAccount,
    { trx, currencyCode }: CreationContext,
  ) {
    if (id !== undefined) return id;
    const account = await this.accounts.createAccount(
      { name, accountType: ACCOUNT_TYPE.INCOME, currencyCode, active: true },
      trx,
      { ignoreUniqueName: false, ignoreAccountCode: true },
    );
    return account.id;
  }
}
