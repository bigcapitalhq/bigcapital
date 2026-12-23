import { Injectable } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { events } from '@/common/events/events';
import { runAfterTransaction } from '@/modules/Tenancy/TenancyDB/TransactionsHooks';
import { PaymentReceivedSmsNotification } from '../PaymentReceivedSmsNotification';
import { IPaymentReceivedCreatedPayload } from '../types/PaymentReceived.types';

@Injectable()
export class PaymentReceivedSmsNotificationSubscriber {
  constructor(
    private readonly paymentReceivedSmsNotification: PaymentReceivedSmsNotification,
  ) {}

  /**
   * Sends an SMS after payment creation unless the caller suppressed buyer notifications.
   * @param {IPaymentReceivedCreatedPayload} payload -
   */
  @OnEvent(events.paymentReceive.onCreated)
  private async handleNotifyBySmsAfterCreation({
    paymentReceiveId,
    suppressCustomerNotifications,
    trx,
  }: IPaymentReceivedCreatedPayload) {
    if (suppressCustomerNotifications) return;

    runAfterTransaction(trx, async () => {
      try {
        await this.paymentReceivedSmsNotification.notifyDetailsBySmsAfterCreation(
          paymentReceiveId,
        );
      } catch (_error) {}
    });
  }
}
