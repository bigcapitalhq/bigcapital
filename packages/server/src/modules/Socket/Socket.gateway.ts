import {
  WebSocketGateway,
  WebSocketServer,
  OnGatewayConnection,
  OnGatewayDisconnect,
  OnGatewayInit,
} from '@nestjs/websockets';
import type { Knex } from 'knex';
import type { ExtendedError, Namespace, Socket } from 'socket.io';
import { Logger, UnauthorizedException } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { JsonWebTokenError } from '@nestjs/jwt';
import { events } from '@/common/events/events';
import { AuthSocketAuthorizationService } from '../Auth/commands/AuthSocketAuthorization.service';
import type { IBankTransactionRecognizedEventPayload } from '../BankingTranasctionsRegonize/_types';
import type { Notification } from '../Notifications/models/Notification.model';
import type { ISaleEstimateEventDeliveredPayload } from '../SaleEstimates/types/SaleEstimates.types';
import type { ISaleInvoiceEventDeliveredPayload } from '../SaleInvoices/SaleInvoice.types';
import { TenancyContext } from '../Tenancy/TenancyContext.service';
import { runAfterTransaction } from '../Tenancy/TenancyDB/TransactionsHooks';
import type {
  ITenantUserDeletedPayload,
  ITenantUserInactivatedPayload,
} from '../UsersModule/Users.types';

/**
 * Names the room shared by dashboards viewing the same workspace.
 */
function tenantRoom(tenantId: number): string {
  return `tenant:${tenantId}`;
}

/**
 * Groups all sessions for a user so access can be revoked across workspaces.
 */
function userRoom(userId: number): string {
  return `user:${userId}`;
}

/**
 * Groups a user's tabs that are viewing the same workspace.
 */
function tenantUserRoom(tenantId: number, userId: number): string {
  return `${tenantRoom(tenantId)}:${userRoom(userId)}`;
}

@WebSocketGateway({
  namespace: '/',
  path: '/socket',
  cors: {
    origin: '*',
    methods: ['GET', 'POST'],
  },
})
export class SocketGateway
  implements OnGatewayInit, OnGatewayConnection, OnGatewayDisconnect
{
  @WebSocketServer()
  server: Namespace;

  private readonly logger = new Logger('SocketGateway');

  constructor(
    private readonly auth: AuthSocketAuthorizationService,
    private readonly tenancyContext: TenancyContext,
  ) {}

  /**
   * Registers the dashboard authorization middleware.
   */
  afterInit(server: Namespace) {
    server.use(this.authorizeConnection.bind(this));
    this.logger.log('Socket.IO Gateway initialized');
  }

  /**
   * Assigns rooms from verified membership on each connection and reconnect.
   */
  private async authorizeConnection(
    client: Socket,
    next: (error?: ExtendedError) => void,
  ): Promise<void> {
    try {
      const { token, organizationId } = client.handshake.auth;
      const { userId, tenantId, expiresAt } = await this.auth.authorize(
        token,
        organizationId,
      );
      client.data.expiresAt = expiresAt;
      await client.join([
        userRoom(userId),
        tenantRoom(tenantId),
        tenantUserRoom(tenantId, userId),
      ]);
    } catch (error) {
      if (
        error instanceof UnauthorizedException ||
        error instanceof JsonWebTokenError
      ) {
        return next(new Error('Unauthorized'));
      }
      // A middleware rejection stops Socket.IO retries. A transport close allows backoff.
      this.logger.error(
        'Dashboard connection temporarily unavailable',
        error instanceof Error ? error.name : undefined,
      );
      client.conn.close();
      return next(new Error('Connection unavailable'));
    }
    next();
  }

  /**
   * Reconnects at session expiry so a socket cannot outlive its authorization.
   */
  handleConnection(client: Socket) {
    // Remember-me sessions can outlast Node's maximum timeout.
    const delay = Math.min(client.data.expiresAt - Date.now(), 2 ** 31 - 1);
    const timer = setTimeout(() => client.conn.close(), delay);
    client.once('disconnect', () => clearTimeout(timer));
    this.logger.log(`Client connected: ${client.id}`);
  }

  /**
   * Logs when Socket.IO removes a disconnected dashboard from its rooms.
   */
  handleDisconnect(client: Socket) {
    this.logger.log(`Client disconnected: ${client.id}`);
  }

  /**
   * Stops delivery to all sessions when a system user loses access.
   */
  @OnEvent(events.tenantUser.onInactivated)
  @OnEvent(events.tenantUser.onDeleted)
  disconnectUser({
    tenantUser,
  }: ITenantUserDeletedPayload | ITenantUserInactivatedPayload) {
    if (tenantUser.systemUserId) {
      this.server.in(userRoom(tenantUser.systemUserId)).disconnectSockets(true);
    }
  }

  /**
   * Signals a successful Plaid sync without sending transaction data.
   */
  emitNewTransactionsData(tenantId: number) {
    this.server.to(tenantRoom(tenantId)).emit('NEW_TRANSACTIONS_DATA');
  }

  /** Refreshes the workspace only after the invoice and customer balance have committed. */
  @OnEvent(events.saleInvoice.onDelivered)
  onSaleInvoiceDelivered({
    trx,
  }: ISaleInvoiceEventDeliveredPayload): Promise<void> {
    return this.emitDeliveryAfterCommit(trx, 'SALE_INVOICE_DELIVERED');
  }

  /** Tells the workspace when an estimate's delivery status is visible. */
  @OnEvent(events.saleEstimate.onDelivered)
  onSaleEstimateDelivered({
    trx,
  }: ISaleEstimateEventDeliveredPayload): Promise<void> {
    return this.emitDeliveryAfterCommit(trx, 'SALE_ESTIMATE_DELIVERED');
  }

  /** Sends the delivery signal to the originating workspace only after commit. */
  private async emitDeliveryAfterCommit(
    trx: Knex.Transaction,
    signal: 'SALE_INVOICE_DELIVERED' | 'SALE_ESTIMATE_DELIVERED',
  ): Promise<void> {
    const tenant = await this.tenancyContext.getTenant();
    if (!tenant) return;

    runAfterTransaction(
      trx,
      /** Keep document and customer data out of the workspace notification. */
      () => {
        this.server.to(tenantRoom(tenant.id)).emit(signal);
      },
    );
  }

  /**
   * Tells dashboards in the current workspace when bank rule matches are visible.
   */
  @OnEvent(events.bankRecognize.onRecognized)
  async onBankTransactionsRecognized({
    trx,
  }: IBankTransactionRecognizedEventPayload): Promise<void> {
    const tenant = await this.tenancyContext.getTenant();
    if (tenant) {
      runAfterTransaction(trx, () => {
        this.server
          .to(tenantRoom(tenant.id))
          .emit('BANK_TRANSACTIONS_RECOGNIZED');
      });
    }
  }

  /**
   * Refreshes all connected organizations when the server license changes.
   */
  @OnEvent(events.settings.enterpriseLicenseChanged)
  emitEnterpriseLicenseChanged() {
    this.server.emit('ENTERPRISE_LICENSE_CHANGED');
  }

  // Method to emit SUBSCRIPTION_CHANGED event
  emitSubscriptionChanged() {
    this.server.emit('SUBSCRIPTION_CHANGED');
    this.logger.log('Emitted SUBSCRIPTION_CHANGED event');
  }

  /**
   * Delivers a saved notice to its recipient or, for automated jobs, the workspace.
   */
  emitNotification(tenantId: number, notification: Notification) {
    const room =
      notification.userId === null
        ? tenantRoom(tenantId)
        : tenantUserRoom(tenantId, notification.userId);
    this.server.to(room).emit('NOTIFICATION', notification);
  }

  // Method to emit WORKSPACES_CHANGED event
  emitWorkspacesChanged() {
    this.server.emit('WORKSPACES_CHANGED');
    this.logger.log('Emitted WORKSPACES_CHANGED event');
  }
}
