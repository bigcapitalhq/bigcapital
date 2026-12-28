import type { Ability } from '@casl/ability';
import { Injectable } from '@nestjs/common';
import type { Knex } from 'knex';
import type {
  ChannelAutoPostSelection,
  ChannelConnector,
} from './ChannelConnector';
import type { OrderSnapshot } from './ChannelOrderPreview';
import type { SalesChannelProvider } from './ChannelIdentifiers';
import type { SalesChannel } from './models/SalesChannel';
import type {
  ChannelActionDto,
  ChannelBulkActionDto,
  ChannelMappingsDto,
  ChannelPreviewDto,
  ChannelRecordsQueryDto,
  ChannelStatusDto,
} from './SalesChannel.dto';
import { GetChannelConnectionsService } from './queries/GetChannelConnections.service';
import { GetChannelStoreService } from './queries/GetChannelStore.service';
import { GetActiveChannelStoreService } from './queries/GetActiveChannelStore.service';
import { GetSalesChannelService } from './queries/GetSalesChannel.service';
import { GetSalesChannelRecordsService } from './queries/GetSalesChannelRecords.service';
import { FindReadyChannelOrdersService } from './queries/FindReadyChannelOrders.service';
import { UpdateChannelVersionService } from './commands/UpdateChannelVersion.service';
import { ChangeChannelStatusService } from './commands/ChangeChannelStatus.service';
import { SaveChannelMappingsService } from './commands/SaveChannelMappings.service';
import { PreviewChannelOrdersService } from './commands/PreviewChannelOrders.service';
import {
  SaveChannelPreviewService,
  type ChannelSyncProgress,
} from './commands/SaveChannelPreview.service';
import { PostChannelOrderAutomaticallyService } from './commands/PostChannelOrderAutomatically.service';
import { BulkChannelRecordActionService } from './commands/BulkChannelRecordAction.service';
import { ApplyChannelRecordActionService } from './commands/ApplyChannelRecordAction.service';

@Injectable()
export class SalesChannelsApplication {
  /**
   * Provides the channel operations shared by controllers, connectors and workers.
   */
  constructor(
    private readonly connectionsQuery: GetChannelConnectionsService,
    private readonly storeQuery: GetChannelStoreService,
    private readonly activeStoreQuery: GetActiveChannelStoreService,
    private readonly channelQuery: GetSalesChannelService,
    private readonly recordsQuery: GetSalesChannelRecordsService,
    private readonly readyOrders: FindReadyChannelOrdersService,
    private readonly versions: UpdateChannelVersionService,
    private readonly statusChanges: ChangeChannelStatusService,
    private readonly mappings: SaveChannelMappingsService,
    private readonly orderPreview: PreviewChannelOrdersService,
    private readonly previewWriter: SaveChannelPreviewService,
    private readonly autoPosting: PostChannelOrderAutomaticallyService,
    private readonly bulkActions: BulkChannelRecordActionService,
    private readonly recordActions: ApplyChannelRecordActionService,
  ) {}

  /**
   * Lists the provider's public store connections.
   */
  connections(connector: ChannelConnector) {
    return this.connectionsQuery.connections(connector);
  }

  /**
   * Resolves a store and locks it when the caller supplies a transaction.
   */
  store(
    provider: SalesChannelProvider,
    channelId?: number,
    trx?: Knex.Transaction,
  ) {
    return this.storeQuery.store(provider, channelId, trx);
  }

  /**
   * Resolves a connected store that can accept new work.
   */
  activeStore(
    provider: SalesChannelProvider,
    channelId?: number,
    trx?: Knex.Transaction,
  ) {
    return this.activeStoreQuery.activeStore(provider, channelId, trx);
  }

  /**
   * Returns the selected store's settings and permissions for the current user.
   */
  getChannel(
    ability: Ability,
    connector: ChannelConnector,
    channelId?: number | null,
  ) {
    return this.channelQuery.getChannel(ability, connector, channelId);
  }

  /**
   * Returns one page of the selected store's current order register.
   */
  getRecords(
    ability: Ability,
    connector: ChannelConnector,
    query: ChannelRecordsQueryDto,
  ) {
    return this.recordsQuery.getRecords(ability, connector, query);
  }

  /**
   * Discovers mapping options from the whole register when opening the mappings dialog.
   */
  getMappingOptions(connector: ChannelConnector, channelId?: number) {
    return this.recordsQuery.getMappingOptions(connector, channelId);
  }

  /**
   * Saves a connector's configuration changes against the reviewed store version.
   */
  updateVersion(
    store: SalesChannel,
    changes: Partial<SalesChannel>,
    trx?: Knex.Transaction,
  ) {
    return this.versions.updateVersion(store, changes, trx);
  }

  /**
   * Pauses, resumes or disconnects a store.
   */
  changeStatus(body: ChannelStatusDto, connector: ChannelConnector) {
    return this.statusChanges.changeStatus(body, connector);
  }

  /**
   * Saves validated accounting mappings for a store.
   */
  saveMappings(body: ChannelMappingsDto, connector: ChannelConnector) {
    return this.mappings.saveMappings(body, connector);
  }

  /**
   * Scans the requested order window and replaces the visible preview.
   */
  preview(body: ChannelPreviewDto, connector: ChannelConnector) {
    return this.orderPreview.preview(body, connector);
  }

  /**
   * Persists incoming orders together with any incremental sync progress.
   */
  savePreview(
    store: SalesChannel,
    incoming: OrderSnapshot[],
    connector: ChannelConnector,
    sync?: ChannelSyncProgress,
  ) {
    return this.previewWriter.savePreview(store, incoming, connector, sync);
  }

  /**
   * Selects the order revisions ready for automatic posting.
   */
  findReady(
    channelId: number,
    connector: ChannelConnector,
    selection?: ChannelAutoPostSelection,
  ) {
    return this.readyOrders.findReady(channelId, connector, selection);
  }

  /**
   * Rechecks authorization and posts one queued order revision.
   */
  postAutomatically(
    channelId: number,
    connector: ChannelConnector,
    recordId: number,
    expectedRevision: string,
  ) {
    return this.autoPosting.postAutomatically(
      channelId,
      connector,
      recordId,
      expectedRevision,
    );
  }

  /**
   * Excludes or restores a reviewed selection of orders.
   */
  bulkAction(body: ChannelBulkActionDto, connector: ChannelConnector) {
    return this.bulkActions.bulkAction(body, connector);
  }

  /**
   * Applies the operator's decision to a single reviewed order.
   */
  act(
    id: number,
    body: ChannelActionDto,
    connector: ChannelConnector,
    ability: Ability,
  ) {
    return this.recordActions.act(id, body, connector, ability);
  }
}
