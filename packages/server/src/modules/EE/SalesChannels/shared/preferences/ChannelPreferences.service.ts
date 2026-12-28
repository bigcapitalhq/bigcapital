import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import * as moment from 'moment-timezone';
import { ClsService } from 'nestjs-cls';
import { assertChannelPreferences } from '@/modules/SalesChannels/ChannelCapabilities';
import type { ChannelConnector } from '@/modules/SalesChannels/ChannelConnector';
import type { SalesChannel } from '@/modules/SalesChannels/models/SalesChannel';
import { SalesChannelsApplication } from '@/modules/SalesChannels/SalesChannelsApplication.service';
import { checkVersion } from '@/modules/SalesChannels/utils/ChannelSettings.utils';
import { TenancyContext } from '@/modules/Tenancy/TenancyContext.service';
import type { ChannelPreferencesDto } from './ChannelPreferences.dto';

export interface ChannelPreferencePermissions {
  canCreateItems: boolean;
  canCreateCustomers: boolean;
  canPost: boolean;
}

@Injectable()
export class ChannelPreferencesService {
  /** Bind opt-ins to the authenticated actor and the active tenant's settings. */
  constructor(
    private readonly channels: SalesChannelsApplication,
    private readonly tenancy: TenancyContext,
    private readonly cls: ClsService,
  ) {}

  /**
   * Checks the migration and native create permission before recording a tracking opt-in.
   */
  private trackingChange(
    type: 'product' | 'customer',
    current: boolean,
    enabled: boolean | undefined,
    canCreate: boolean,
  ) {
    if (enabled === undefined || enabled === !!current) return;
    if (current === undefined)
      throw new ConflictException(
        `Apply the ${type} tracking migration to this workspace first.`,
      );
    const actor = enabled ? this.cls.get<number>('userId') : null;
    if (enabled && (!canCreate || !actor))
      throw new ForbiddenException(
        type === 'product'
          ? 'Enabling Product Tracking requires permission to create items.'
          : 'Enabling Customer Tracking requires permission to create customers.',
      );
    return type === 'product'
      ? { productTrackingEnabled: enabled, productTrackingBy: actor }
      : { customerTrackingEnabled: enabled, customerTrackingBy: actor };
  }

  /**
   * Keep the original posting authorization until the store explicitly opts out.
   */
  private postingChange(
    store: SalesChannel,
    enabled: boolean | undefined,
    canPost: boolean,
  ) {
    if (enabled === undefined || enabled === !!store.autoPostBy) return;
    if (store.autoPostBy === undefined)
      throw new ConflictException(
        'Apply the automatic posting migration to this workspace first.',
      );
    const actor = enabled ? this.cls.get<number>('userId') : null;
    if (enabled && (!canPost || !actor))
      throw new ForbiddenException(
        'Automatic posting requires permission to create invoices and payments.',
      );
    return { autoPostBy: actor };
  }

  /**
   * Records who enabled posting or tracking, restarting order history only on date changes and stock publishing only on explicit opt-in.
   */
  async savePreferences(
    connector: ChannelConnector,
    {
      channelId,
      version,
      stockSyncEnabled,
      autoPostEnabled,
      productTrackingEnabled,
      customerTrackingEnabled,
      transactionStartDate,
    }: ChannelPreferencesDto,
    permissions: ChannelPreferencePermissions,
  ) {
    assertChannelPreferences(connector.capabilities, {
      stockSyncEnabled,
      autoPostEnabled,
      productTrackingEnabled,
      customerTrackingEnabled,
    });
    const store = await this.channels.store(connector.provider, channelId);
    checkVersion(store, version);
    if (!store?.credentials || store.status === 'disconnected')
      throw new ConflictException('Connect the store first.');
    if (stockSyncEnabled && !connector.requestStockSync)
      throw new BadRequestException(
        'This channel does not support stock sync.',
      );
    if (
      connector.capabilities.stockSync &&
      store.stockSyncVersion === undefined
    )
      throw new ConflictException(
        'Apply the stock sync migration to this workspace first.',
      );
    const stockChanged = stockSyncEnabled !== (store.stockSyncVersion != null);
    const posting = this.postingChange(
      store,
      autoPostEnabled,
      permissions.canPost,
    );
    const products = this.trackingChange(
      'product',
      store.productTrackingEnabled,
      productTrackingEnabled,
      permissions.canCreateItems,
    );
    const customers = this.trackingChange(
      'customer',
      store.customerTrackingEnabled,
      customerTrackingEnabled,
      permissions.canCreateCustomers,
    );
    const dateChanged =
      transactionStartDate !== undefined &&
      transactionStartDate !== store.transactionStartDate;
    if (!stockChanged && !posting && !products && !customers && !dateChanged)
      return store.id;
    if (dateChanged) {
      if (store.transactionStartDate === undefined)
        throw new ConflictException(
          'Apply the transaction start date migration to this workspace first.',
        );
      const { timezone } = await this.tenancy.getTenantMetadata();
      const today = moment.tz(timezone || 'UTC').format('YYYY-MM-DD');
      if (transactionStartDate < '1970-01-01' || transactionStartDate > today)
        throw new BadRequestException(
          'Choose a transaction start date between January 1, 1970 and today.',
        );
    }

    await this.channels.updateVersion(store, {
      ...posting,
      ...products,
      ...customers,
      ...(stockChanged && {
        stockSyncVersion: stockSyncEnabled ? version + 1 : null,
      }),
      ...(dateChanged && { transactionStartDate, syncCursor: null }),
    });
    if (store.status !== 'connected') return store.id;
    // Every settings version invalidates the revisions held by outstanding posting jobs.
    if (posting ? posting.autoPostBy : store.autoPostBy)
      await connector.requestAutoPost?.(store.id);
    if (dateChanged) await connector.requestSync(store.id);
    if (stockChanged && stockSyncEnabled)
      await connector.requestStockSync(store.id);
    return store.id;
  }
}
