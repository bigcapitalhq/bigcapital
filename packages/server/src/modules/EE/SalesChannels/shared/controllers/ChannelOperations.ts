import type { Ability } from '@casl/ability';
import {
  Body,
  Get,
  HttpCode,
  Param,
  ParseIntPipe,
  Post,
  Put,
  Query,
  Req,
} from '@nestjs/common';
import { ApiBody, ApiOkResponse } from '@nestjs/swagger';
import type { Request } from 'express';
import { ItemAction } from '@/interfaces/Item';
import { CustomerAction } from '@/modules/Customers/types/Customers.types';
import { AbilitySubject } from '@/modules/Roles/Roles.types';
import { canPost } from '@/modules/SalesChannels/ChannelPayments';
import {
  ChannelActionDto,
  ChannelBulkActionDto,
  ChannelMappingsDto,
  ChannelMappingOptionsDto,
  ChannelPreviewDto,
  ChannelQueryDto,
  ChannelRecordsQueryDto,
  ChannelStatusDto,
  ChannelTargetDto,
  SalesChannelConnectionsDto,
  SalesChannelDto,
  SalesChannelRecordsDto,
} from '@/modules/SalesChannels/SalesChannel.dto';
import { SalesChannelsApplication } from '@/modules/SalesChannels/SalesChannelsApplication.service';
import type { ChannelConnector } from '@/modules/SalesChannels/ChannelConnector';
import { ChannelPreferencesDto } from '../preferences/ChannelPreferences.dto';
import type { ChannelPreferencesService } from '../preferences/ChannelPreferences.service';
import type { ChannelSyncService } from '../sync/ChannelSync.service';

export type ChannelRequest = Request & { ability: Ability };

/** Define the common routes with the provider's published preferences schema and shared validation. */
export function ChannelOperations(
  preferencesDto: typeof ChannelPreferencesDto = ChannelPreferencesDto,
) {
  abstract class ProviderChannelOperations {
    /**
     * Binds every inherited route to the provider selected by its controller.
     */
    protected constructor(
      private readonly channels: SalesChannelsApplication,
      private readonly connector: ChannelConnector,
      private readonly orderSync: ChannelSyncService,
      private readonly preferences: ChannelPreferencesService,
    ) {}

    /**
     * Lists available stores and approval readiness without opening any register.
     */
    @ApiOkResponse({ type: SalesChannelConnectionsDto })
    @Get('connections')
    connections() {
      return this.channels.connections(this.connector);
    }

    /**
     * Starts an order and refund sync using the current store's saved start date.
     */
    @ApiOkResponse({ type: SalesChannelDto })
    @Post('sync')
    @HttpCode(200)
    async syncOrders(
      @Req() request: ChannelRequest,
      @Body() body: ChannelTargetDto,
    ) {
      const channelId = await this.orderSync.syncNow(
        this.connector,
        body?.channelId,
      );
      return this.register(request, channelId);
    }

    /**
     * Saves the store's history, automatic posting, tracking and stock preferences together.
     */
    @ApiOkResponse({ type: SalesChannelDto })
    @ApiBody({ type: preferencesDto })
    @Put('preferences')
    async savePreferences(
      @Body() body: ChannelPreferencesDto,
      @Req() request: ChannelRequest,
    ) {
      // Apply the shared consent and scheduling rules to this connection.
      const channelId = await this.preferences.savePreferences(
        this.connector,
        body,
        {
          canPost: canPost(request.ability),
          canCreateItems: request.ability.can(
            ItemAction.CREATE,
            AbilitySubject.Item,
          ),
          canCreateCustomers: request.ability.can(
            CustomerAction.Create,
            AbilitySubject.Customer,
          ),
        },
      );
      return this.register(request, channelId);
    }

    /**
     * Returns the selected connection and settings without loading its orders.
     */
    @ApiOkResponse({ type: SalesChannelDto })
    @Get()
    getChannel(
      @Req() request: ChannelRequest,
      @Query() query: ChannelQueryDto,
    ) {
      return this.register(request, query.channelId);
    }

    /**
     * Reviews one page of saved orders without contacting the provider.
     */
    @ApiOkResponse({ type: SalesChannelRecordsDto })
    @Get('records')
    getRecords(
      @Req() request: ChannelRequest,
      @Query() query: ChannelRecordsQueryDto,
    ) {
      return this.channels.getRecords(request.ability, this.connector, query);
    }

    /**
     * Lists the gateways and tax rates observed on any page of the current preview.
     */
    @ApiOkResponse({ type: ChannelMappingOptionsDto })
    @Get('mapping-options')
    getMappingOptions(@Query() query: ChannelQueryDto) {
      return this.channels.getMappingOptions(this.connector, query.channelId);
    }

    /**
     * Returns the exact store that handled a command, even if another connection was just added.
     */
    protected register(request: ChannelRequest, channelId?: number | null) {
      return this.channels.getChannel(
        request.ability,
        this.connector,
        channelId,
      );
    }

    /**
     * Pauses, resumes or disconnects the store without deleting import history.
     */
    @ApiOkResponse({ type: SalesChannelDto })
    @Post('status')
    @HttpCode(200)
    async changeStatus(
      @Body() body: ChannelStatusDto,
      @Req() request: ChannelRequest,
    ) {
      const channelId = await this.channels.changeStatus(body, this.connector);
      return this.register(request, channelId);
    }

    /**
     * Saves verified account, customer and tax mappings.
     */
    @ApiOkResponse({ type: SalesChannelDto })
    @Put('mappings')
    async saveMappings(
      @Body() body: ChannelMappingsDto,
      @Req() request: ChannelRequest,
    ) {
      const channelId = await this.channels.saveMappings(body, this.connector);
      return this.register(request, channelId);
    }

    /**
     * Syncs a bounded window and applies refunds to previously approved sales.
     */
    @ApiOkResponse({ type: SalesChannelDto })
    @Post('preview')
    @HttpCode(200)
    async preview(
      @Body() body: ChannelPreviewDto,
      @Req() request: ChannelRequest,
    ) {
      const channelId = await this.channels.preview(body, this.connector);
      return this.register(request, channelId);
    }

    /**
     * Excludes or restores a selection of unposted orders in one transaction.
     */
    @ApiOkResponse({ type: SalesChannelDto })
    @Post('records/bulk-action')
    @HttpCode(200)
    async bulkAction(
      @Body() body: ChannelBulkActionDto,
      @Req() request: ChannelRequest,
    ) {
      const channelId = await this.channels.bulkAction(body, this.connector);
      return this.register(request, channelId);
    }

    /**
     * Applies a reviewed order action or confirms an actual manual return of funds.
     */
    @ApiOkResponse({ type: SalesChannelDto })
    @Post('records/:id/action')
    @HttpCode(200)
    async act(
      @Param('id', ParseIntPipe) id: number,
      @Body() body: ChannelActionDto,
      @Req() request: ChannelRequest,
    ) {
      const channelId = await this.channels.act(
        id,
        body,
        this.connector,
        request.ability,
      );
      return this.register(request, channelId);
    }
  }

  return ProviderChannelOperations;
}
