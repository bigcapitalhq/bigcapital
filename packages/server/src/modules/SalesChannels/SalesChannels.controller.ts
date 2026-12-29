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
import { ApiOkResponse } from '@nestjs/swagger';
import type { Request } from 'express';
import {
  ChannelActionDto,
  ChannelBulkActionDto,
  ChannelMappingsDto,
  ChannelMappingOptionsDto,
  ChannelPreviewDto,
  ChannelQueryDto,
  ChannelRecordsQueryDto,
  ChannelStatusDto,
  SalesChannelDto,
  SalesChannelRecordsDto,
} from './SalesChannel.dto';
import { SalesChannelsApplication } from './SalesChannelsApplication.service';
import type { ChannelConnector } from './ChannelConnector';

export type ChannelRequest = Request & { ability: Ability };

export abstract class ChannelOperations {
  /**
   * Binds every inherited route to the provider selected by its controller.
   */
  protected constructor(
    protected readonly channels: SalesChannelsApplication,
    private readonly connector: ChannelConnector,
  ) {}

  /**
   * Returns the selected connection and settings without loading its orders.
   */
  @ApiOkResponse({ type: SalesChannelDto })
  @Get()
  getChannel(@Req() request: ChannelRequest, @Query() query: ChannelQueryDto) {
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
    return this.channels.getChannel(request.ability, this.connector, channelId);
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
