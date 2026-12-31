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
import { AccountTransaction } from '@/modules/Accounts/models/AccountTransaction.model';
import { CreditNote } from '@/modules/CreditNotes/models/CreditNote';
import { RecurringJournalEntry } from '@/modules/EE/RecurringJournals/models/RecurringJournalEntry';
import { Expense } from '@/modules/Expenses/models/Expense.model';
import { ManualJournalEntry } from '@/modules/ManualJournals/models/ManualJournalEntry';
import { ManualJournalProject } from '@/modules/ManualJournals/models/ManualJournalProject';
import { PaymentReceived } from '@/modules/PaymentReceived/models/PaymentReceived';
import { RecurringInvoice } from '@/modules/RecurringInvoices/models/RecurringInvoice';
import { SaleEstimate } from '@/modules/SaleEstimates/models/SaleEstimate';
import { SaleInvoice } from '@/modules/SaleInvoices/models/SaleInvoice';
import { SaleReceipt } from '@/modules/SaleReceipts/models/SaleReceipt';

@Injectable()
export class EditCustomer {
  /**
   * @param {UnitOfWork} uow - Unit of work service.
   * @param {EventEmitter2} eventPublisher - Event emitter service.
   * @param {CreateEditCustomerDTO} customerDTO - Customer DTO.
   * @param {TenantModelProxy<typeof Customer>} customerModel - Customer model.
   * @param {TenantModelProxy<typeof SaleInvoice>} saleInvoiceModel - Sale invoice model.
   * @param {TenantModelProxy<typeof SaleEstimate>} saleEstimateModel - Sale estimate model.
   * @param {TenantModelProxy<typeof SaleReceipt>} saleReceiptModel - Sale receipt model.
   * @param {TenantModelProxy<typeof PaymentReceived>} paymentReceivedModel - Payment received model.
   * @param {TenantModelProxy<typeof CreditNote>} creditNoteModel - Credit note model.
   * @param {TenantModelProxy<typeof RecurringInvoice>} recurringInvoiceModel - Recurring invoice model.
   * @param {TenantModelProxy<typeof AccountTransaction>} accountTransactionModel - Account transaction model.
   * @param {TenantModelProxy<typeof ManualJournalEntry>} manualJournalEntryModel - Manual journal entry model.
   * @param {TenantModelProxy<typeof Expense>} expenseModel - Expense model.
   * @param {TenantModelProxy<typeof RecurringJournalEntry>} recurringJournalEntryModel - Recurring journal entry model.
   * @param {TenantModelProxy<typeof ManualJournalProject>} manualJournalProjectModel - Manual journal project model.
   */
  constructor(
    private uow: UnitOfWork,
    private eventPublisher: EventEmitter2,
    private customerDTO: CreateEditCustomerDTO,

    @Inject(Customer.name)
    private customerModel: TenantModelProxy<typeof Customer>,

    @Inject(SaleInvoice.name)
    private saleInvoiceModel: TenantModelProxy<typeof SaleInvoice>,

    @Inject(SaleEstimate.name)
    private saleEstimateModel: TenantModelProxy<typeof SaleEstimate>,

    @Inject(SaleReceipt.name)
    private saleReceiptModel: TenantModelProxy<typeof SaleReceipt>,

    @Inject(PaymentReceived.name)
    private paymentReceivedModel: TenantModelProxy<typeof PaymentReceived>,

    @Inject(CreditNote.name)
    private creditNoteModel: TenantModelProxy<typeof CreditNote>,

    @Inject(RecurringInvoice.name)
    private recurringInvoiceModel: TenantModelProxy<typeof RecurringInvoice>,

    @Inject(AccountTransaction.name)
    private accountTransactionModel: TenantModelProxy<
      typeof AccountTransaction
    >,

    @Inject(ManualJournalEntry.name)
    private manualJournalEntryModel: TenantModelProxy<
      typeof ManualJournalEntry
    >,

    @Inject(Expense.name)
    private expenseModel: TenantModelProxy<typeof Expense>,

    @Inject(RecurringJournalEntry.name)
    private recurringJournalEntryModel: TenantModelProxy<
      typeof RecurringJournalEntry
    >,

    @Inject(ManualJournalProject.name)
    private manualJournalProjectModel: TenantModelProxy<
      typeof ManualJournalProject
    >,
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
   * Checks whether the customer is referenced by any financial model.
   * @param {Knex.Transaction} trx - Tenant transaction.
   * @param {number} customerId - Customer id.
   */
  private async hasFinancialHistory(
    trx: Knex.Transaction,
    customerId: number,
  ): Promise<boolean> {
    const checks: Array<() => Promise<unknown>> = [
      () =>
        this.saleInvoiceModel()
          .query(trx)
          .where('customerId', customerId)
          .first('id'),
      () =>
        this.saleEstimateModel()
          .query(trx)
          .where('customerId', customerId)
          .first('id'),
      () =>
        this.saleReceiptModel()
          .query(trx)
          .where('customerId', customerId)
          .first('id'),
      () =>
        this.paymentReceivedModel()
          .query(trx)
          .where('customerId', customerId)
          .first('id'),
      () =>
        this.creditNoteModel()
          .query(trx)
          .where('customerId', customerId)
          .first('id'),
      () =>
        this.recurringInvoiceModel()
          .query(trx)
          .where('customerId', customerId)
          .first('id'),
      () =>
        this.accountTransactionModel()
          .query(trx)
          .where('contactId', customerId)
          .first('id'),
      () =>
        this.manualJournalEntryModel()
          .query(trx)
          .where('contactId', customerId)
          .first('id'),
      () =>
        this.expenseModel().query(trx).where('payeeId', customerId).first('id'),
      () =>
        this.recurringJournalEntryModel()
          .query(trx)
          .where('contactId', customerId)
          .first('id'),
      () =>
        this.manualJournalProjectModel()
          .query(trx)
          .where('contactId', customerId)
          .first('id'),
    ];
    for (const check of checks) {
      if (await check()) {
        return true;
      }
    }
    return false;
  }
}
