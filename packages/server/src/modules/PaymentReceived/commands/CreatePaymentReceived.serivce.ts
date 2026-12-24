import { Knex } from 'knex';
import {
  IPaymentReceivedCreateDTO,
  IPaymentReceivedCreatedPayload,
  IPaymentReceivedCreatingPayload,
} from '../types/PaymentReceived.types';
import { PaymentReceivedValidators } from './PaymentReceivedValidators.service';
import { PaymentReceiveDTOTransformer } from './PaymentReceivedDTOTransformer';
import { UnitOfWork } from '@/modules/Tenancy/TenancyDB/UnitOfWork.service';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { PaymentReceived } from '../models/PaymentReceived';
import { events } from '@/common/events/events';
import { Customer } from '@/modules/Customers/models/Customer';
import { TenancyContext } from '@/modules/Tenancy/TenancyContext.service';
import { Inject, Injectable } from '@nestjs/common';
import { TenantModelProxy } from '@/modules/System/models/TenantBaseModel';
import { CreatePaymentReceivedDto } from '../dtos/PaymentReceived.dto';
import type { SaleInvoice } from '@/modules/SaleInvoices/models/SaleInvoice';

@Injectable()
export class CreatePaymentReceivedService {
  constructor(
    private validators: PaymentReceivedValidators,
    private eventPublisher: EventEmitter2,
    private uow: UnitOfWork,
    private transformer: PaymentReceiveDTOTransformer,
    private tenancyContext: TenancyContext,

    @Inject(PaymentReceived.name)
    private paymentReceived: TenantModelProxy<typeof PaymentReceived>,

    @Inject(Customer.name)
    private customer: TenantModelProxy<typeof Customer>,
  ) {}

  /**
   * Creates a new payment receive and store it to the storage
   * with associated invoices payment and journal transactions.
   * @param {IPaymentReceivedCreateDTO} paymentReceiveDTO - Payment receive create DTO.
   * @param {Knex.Transaction} trx - Database transaction.
   * @param options - Internal notification policy for imported payments.
   */
  public async createPaymentReceived(
    paymentReceiveDTO: CreatePaymentReceivedDto,
    trx?: Knex.Transaction,
    options?: { suppressCustomerNotifications?: boolean },
  ) {
    const tenant = await this.tenancyContext.getTenant(true);

    // Creates a payment receive transaction under UOW envirment.
    return this.uow.withTransaction(async (trx: Knex.Transaction) => {
      // Validates the payment receive operation against the locked invoice rows.
      const { paymentReceiveObj, invoicesBeforePayment } = await this.validate(
        paymentReceiveDTO,
        tenant?.metadata.baseCurrency,
        trx,
      );
      // Triggers `onPaymentReceiveCreating` event.
      await this.eventPublisher.emitAsync(events.paymentReceive.onCreating, {
        trx,
        paymentReceiveDTO,
      } as IPaymentReceivedCreatingPayload);

      // Inserts the payment receive transaction.
      const paymentReceive = await this.paymentReceived()
        .query(trx)
        .insertGraphAndFetch({
          ...paymentReceiveObj,
        });
      // Triggers `onPaymentReceiveCreated` event.
      await this.eventPublisher.emitAsync(events.paymentReceive.onCreated, {
        invoicesBeforePayment,
        suppressCustomerNotifications: options?.suppressCustomerNotifications,
        paymentReceive,
        paymentReceiveId: paymentReceive.id,
        paymentReceiveDTO,
        trx,
      } as IPaymentReceivedCreatedPayload);

      return paymentReceive;
    }, trx);
  }

  /**
   * Validates the create payment receive operation: customer existence,
   * payment number uniqueness, deposit account and currency, invoices
   * existence and payment amounts (locks the invoice rows).
   * @param {CreatePaymentReceivedDto} paymentReceiveDTO - Payment receive create DTO.
   * @param {string} baseCurrency - Tenant base currency.
   * @param {Knex.Transaction} trx - Locks the invoice rows (FOR UPDATE).
   * @returns The validated payment and the locked invoices before applying it.
   */
  async validate(
    paymentReceiveDTO: CreatePaymentReceivedDto,
    baseCurrency: string,
    trx: Knex.Transaction,
  ): Promise<{
    paymentReceiveObj: PaymentReceived;
    invoicesBeforePayment: SaleInvoice[];
  }> {
    // Validate customer existance.
    const paymentCustomer = await this.customer()
      .query(trx)
      .findById(paymentReceiveDTO.customerId)
      .throwIfNotFound();

    // Transformes the payment receive DTO to model.
    const paymentReceiveObj = await this.transformCreateDTOToModel(
      paymentCustomer,
      paymentReceiveDTO,
      trx,
    );
    // Validate payment receive number uniquiness.
    await this.validators.validatePaymentReceiveNoExistance(
      paymentReceiveObj.paymentReceiveNo,
      undefined,
      trx,
    );
    // Validate the deposit account existance and type.
    const depositAccount = await this.validators.getDepositAccountOrThrowError(
      paymentReceiveDTO.depositAccountId,
      trx,
    );
    // Validates the payment account currency code.
    this.validators.validatePaymentAccountCurrency(
      depositAccount.currencyCode,
      paymentCustomer.currencyCode,
      baseCurrency,
    );
    // Validate payment receive invoices IDs existance (locks the invoice rows).
    const invoicesBeforePayment =
      await this.validators.validateInvoicesIDsExistance(
        paymentReceiveDTO.customerId,
        paymentReceiveDTO.entries,
        trx,
      );
    // Validate invoice payment amount against the locked rows.
    await this.validators.validateInvoicesPaymentsAmount(
      paymentReceiveDTO.entries,
      [],
      trx,
    );
    return { paymentReceiveObj, invoicesBeforePayment };
  }

  /**
   * Transform the create payment receive DTO.
   * @param {ICustomer} customer
   * @param {IPaymentReceivedCreateDTO} paymentReceiveDTO
   * @returns
   */
  private transformCreateDTOToModel = async (
    customer: Customer,
    paymentReceiveDTO: IPaymentReceivedCreateDTO,
    trx: Knex.Transaction,
  ) => {
    return this.transformer.transformPaymentReceiveDTOToModel(
      customer,
      paymentReceiveDTO,
      undefined,
      trx,
    );
  };
}
