import { Inject, Injectable } from '@nestjs/common';
import { Knex } from 'knex';
import {
  ICustomerEventEditedPayload,
  ICustomerEventEditingPayload,
} from '../types/Customers.types';
import { CreateEditCustomerDTO } from './CreateEditCustomerDTO.service';
import { Customer } from '../models/Customer';
import { events } from '@/common/events/events';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { UnitOfWork } from '@/modules/Tenancy/TenancyDB/UnitOfWork.service';
import { TenantModelProxy } from '@/modules/System/models/TenantBaseModel';
import { EditCustomerDto } from '../dtos/EditCustomer.dto';
import { ServiceError } from '@/modules/Items/ServiceError';
import { ERRORS } from '../constants';

const CUSTOMER_FINANCIAL_HISTORY_TABLES = [
  ['sales_invoices', 'customerId'],
  ['sales_estimates', 'customerId'],
  ['sales_receipts', 'customerId'],
  ['payment_receives', 'customerId'],
  ['credit_notes', 'customerId'],
  ['recurring_invoices', 'customerId'],
  ['accounts_transactions', 'contactId'],
  ['manual_journals_entries', 'contactId'],
  ['expenses_transactions', 'payeeId'],
  ['recurring_journal_entries', 'contactId'],
  ['projects', 'contactId'],
] as const;

@Injectable()
export class EditCustomer {
  /**
   * @param {UnitOfWork} uow - Unit of work service.
   * @param {EventEmitter2} eventPublisher - Event emitter service.
   * @param {CreateEditCustomerDTO} customerDTO - Customer DTO.
   * @param {TenantModelProxy<typeof Customer>} contactModel - Customer model.
   */
  constructor(
    private uow: UnitOfWork,
    private eventPublisher: EventEmitter2,
    private customerDTO: CreateEditCustomerDTO,

    @Inject(Customer.name)
    private customerModel: TenantModelProxy<typeof Customer>,
  ) {}

  /**
   * Edits details of the given customer.
   * @param {number} customerId
   * @param {ICustomerEditDTO} customerDTO
   * @return {Promise<ICustomer>}
   */
  public async editCustomer(
    customerId: number,
    customerDTO: EditCustomerDto,
  ): Promise<Customer> {
    // Retrieve the customer or throw not found error.
    const oldCustomer = await this.customerModel()
      .query()
      .findById(customerId)
      .throwIfNotFound();

    // Transforms the given customer DTO to object.
    const customerObj = this.customerDTO.transformEditDTO(customerDTO);

    // Edits the given customer under unit-of-work environment.
    return this.uow.withTransaction(async (trx: Knex.Transaction) => {
      // Prevents changing the currency when the customer has financial history.
      await this.validateCurrencyChange(trx, oldCustomer, customerDTO);

      // Triggers `onCustomerEditing` event.
      await this.eventPublisher.emitAsync(events.customers.onEditing, {
        customerDTO,
        customerId,
        trx,
      } as ICustomerEventEditingPayload);

      // Edits the customer details on the storage.
      const customer = await this.customerModel()
        .query()
        .updateAndFetchById(customerId, {
          ...customerObj,
        });
      // Triggers `onCustomerEdited` event.
      await this.eventPublisher.emitAsync(events.customers.onEdited, {
        customerId,
        customer,
        trx,
      } as ICustomerEventEditedPayload);

      return customer;
    });
  }

  /**
   * Validates that the customer currency can only change when there is no
   * existing financial history or balance.
   * @param {Knex.Transaction} trx - Tenant transaction.
   * @param {Customer} oldCustomer - Existing customer.
   * @param {EditCustomerDto} customerDTO - Edit DTO.
   */
  private async validateCurrencyChange(
    trx: Knex.Transaction,
    oldCustomer: Customer,
    customerDTO: EditCustomerDto,
  ): Promise<void> {
    const nextCurrencyCode =
      typeof customerDTO.currencyCode === 'string'
        ? customerDTO.currencyCode.trim()
        : '';
    const isCurrencyChanged =
      Boolean(nextCurrencyCode) &&
      nextCurrencyCode !== oldCustomer.currencyCode;

    if (!isCurrencyChanged) {
      return;
    }
    const hasBalance =
      Number(oldCustomer.balance ?? 0) !== 0 ||
      Number(oldCustomer.openingBalance ?? 0) !== 0;

    if (hasBalance || (await this.hasFinancialHistory(trx, oldCustomer.id))) {
      throw new ServiceError(
        ERRORS.CUSTOMER_CANNOT_CHANGE_CURRENCY,
        'Cannot change currency: the contact has existing transactions or financial history.',
      );
    }
  }

  /**
   * Checks whether the customer is referenced by any financial table.
   * @param {Knex.Transaction} trx - Tenant transaction.
   * @param {number} customerId - Customer id.
   */
  private async hasFinancialHistory(
    trx: Knex.Transaction,
    customerId: number,
  ): Promise<boolean> {
    for (const [table, column] of CUSTOMER_FINANCIAL_HISTORY_TABLES) {
      const record = await trx(table).where(column, customerId).first('id');

      if (record) {
        return true;
      }
    }
    return false;
  }
}
