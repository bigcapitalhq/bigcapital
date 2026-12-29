import { Injectable } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { events } from '@/common/events/events';
import { CreateNotificationService } from '../commands/CreateNotification.service';
import { SocketGateway } from '@/modules/Socket/Socket.gateway';
import { IComputeItemCostJobCompletedPayload } from '@/modules/InventoryCost/types/InventoryCost.types';
import { TenancyContext } from '@/modules/Tenancy/TenancyContext.service';

@Injectable()
export class InventoryCostNotificationsSubscriber {
  constructor(
    private readonly createNotificationService: CreateNotificationService,
    private readonly socketGateway: SocketGateway,
    private readonly tenancyContext: TenancyContext,
  ) {}

  /**
   * Saves and delivers the cost calculation notice in the originating workspace.
   * @param {IComputeItemCostJobCompletedPayload} payload - Event payload
   */
  @OnEvent(events.inventory.onComputeItemCostJobCompleted)
  async handleCostCalculationCompleted(
    payload: IComputeItemCostJobCompletedPayload,
  ) {
    const { itemId, userId, startingDate, organizationId } = payload;

    try {
      // Resolve the socket room from the same tenant context as the database write.
      const tenant = await this.tenancyContext.getTenant();
      if (!tenant || tenant.organizationId !== organizationId) {
        return;
      }

      // Create notification in database
      const notification =
        await this.createNotificationService.createNotification({
          userId: userId ?? null,
          title: 'Cost Calculation Complete',
          message: `Item cost calculation has been completed successfully for item #${itemId}.`,
          type: 'success',
          category: 'inventory',
          metadata: {
            itemId,
            startingDate,
            event: 'inventory.costCalculationCompleted',
          },
        });

      // Emit real-time notification via Socket.IO
      this.socketGateway.emitNotification(tenant.id, notification);
    } catch (error) {
      console.error(
        '[InventoryCostNotificationsSubscriber] Failed to create notification:',
        error,
      );
      // Don't throw - we don't want to break the cost calculation flow
    }
  }
}
