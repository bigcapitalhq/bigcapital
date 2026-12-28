import type { Ability } from '@casl/ability';
import { Inject, Injectable } from '@nestjs/common';
import { ModuleRef } from '@nestjs/core';
import type { Knex } from 'knex';
import * as moment from 'moment-timezone';
import { UniqueViolationError } from 'objection';
import type { SalesChannelProvider } from '@/modules/SalesChannels/ChannelIdentifiers';
import { SalesChannel } from '@/modules/SalesChannels/models/SalesChannel';
import { SalesChannelsApplication } from '@/modules/SalesChannels/SalesChannelsApplication.service';
import { storeUrlHash } from '@/modules/SalesChannels/storeUrlHash';
import { assertChannelProvider } from '@/modules/SalesChannels/utils/ChannelSettings.utils';
import type { TenantModelProxy } from '@/modules/System/models/TenantBaseModel';
import { TenancyContext } from '@/modules/Tenancy/TenancyContext.service';
import {
  ChannelDefaultMappingsService,
  type ChannelDefaultNames,
} from '../mappings/ChannelDefaultMappings.service';
import {
  duplicateChannelStore,
  type ValidatedChannelConnection,
} from './ChannelConnectionValidator';

interface ChannelInstallation {
  readonly encryptedCredentials: string;
  readonly webhookRoute?: string | null;
  readonly defaultNames: ChannelDefaultNames;
}

@Injectable()
export class ChannelConnectionService {
  /** Keep connection writes and accounting defaults on the same tenant transaction. */
  constructor(
    @Inject(SalesChannel.name)
    private readonly salesChannelModel: TenantModelProxy<typeof SalesChannel>,
    private readonly channels: SalesChannelsApplication,
    private readonly tenancy: TenancyContext,
    private readonly modules: ModuleRef,
  ) {}

  /** Commit a verified installation without changing the identity or history of a reconnected store. */
  async connect(
    { provider, storeUrl, name, current }: ValidatedChannelConnection,
    { encryptedCredentials, webhookRoute, defaultNames }: ChannelInstallation,
    ability: Ability,
  ): Promise<number> {
    if (current) assertChannelProvider(current, provider);
    const { baseCurrency, timezone } = await this.tenancy.getTenantMetadata();
    return this.salesChannelModel().transaction(
      /**
       * Preserve reviewed mappings on rotation and seed previously unmapped stores once.
       */
      async (trx) => {
        const settings: Partial<SalesChannel> = {
          name,
          credentials: encryptedCredentials,
          webhookRoute: webhookRoute ?? null,
          pendingWebhook: null,
          status: 'connected',
        };
        if (!current?.mappings) {
          // Keep request-scoped account commands out of the background sync worker.
          const defaults = await this.modules.resolve(
            ChannelDefaultMappingsService,
          );
          const initial = await defaults.create(
            trx,
            baseCurrency,
            ability,
            defaultNames,
          );
          if (initial) settings.mappings = JSON.stringify(initial);
        }
        if (current) {
          await this.channels.updateVersion(current, settings, trx);
          return current.id;
        }
        const created = await this.insertStore(
          trx,
          { ...settings, provider, storeUrl },
          timezone,
        );
        return created.id;
      },
    );
  }

  /**
   * Applies the initial sync window and reports concurrent approvals of the same store.
   */
  private async insertStore(
    trx: Knex.Transaction,
    settings: Partial<SalesChannel> &
      Pick<SalesChannel, 'provider' | 'storeUrl'>,
    timezone: string,
  ) {
    try {
      return await this.salesChannelModel()
        .query(trx)
        .insert({
          ...settings,
          storeUrlHash: storeUrlHash(settings.storeUrl),
          version: 1,
          transactionStartDate: moment
            .tz(timezone || 'UTC')
            .subtract(1, 'day')
            .format('YYYY-MM-DD'),
        });
    } catch (error) {
      if (error instanceof UniqueViolationError) throw duplicateChannelStore();
      throw error;
    }
  }

  /**
   * Invalidates routing and credentials before attempting remote cleanup.
   */
  async disconnect(provider: SalesChannelProvider, store: SalesChannel) {
    assertChannelProvider(store, provider);
    await this.channels.updateVersion(store, {
      status: 'disconnected',
      credentials: null,
      ...(store.autoPostBy && { autoPostBy: null }),
      ...(store.productTrackingEnabled && {
        productTrackingEnabled: false,
        productTrackingBy: null,
      }),
      ...(store.customerTrackingEnabled && {
        customerTrackingEnabled: false,
        customerTrackingBy: null,
      }),
      ...(store.stockSyncVersion != null && { stockSyncVersion: null }),
      webhookRoute: null,
      pendingWebhook: null,
    });
  }
}
