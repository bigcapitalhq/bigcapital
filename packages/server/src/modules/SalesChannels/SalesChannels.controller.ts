import type { Ability } from '@casl/ability';
import {
  Body,
  ForbiddenException,
  Get,
  HttpCode,
  Param,
  ParseIntPipe,
  Post,
  Put,
  Req,
} from '@nestjs/common';
import { ApiOkResponse } from '@nestjs/swagger';
import type { Request } from 'express';
import { AbilitySubject } from '../Roles/Roles.types';
import { SaleInvoiceAction } from '../SaleInvoices/SaleInvoice.types';
import { PaymentReceiveAction } from '../PaymentReceived/types/PaymentReceived.types';
import {
  ChannelActionDto,
  ChannelBulkActionDto,
  ChannelMappingsDto,
  ChannelPreviewDto,
  ChannelStatusDto,
  SalesChannelDto,
} from './SalesChannel.dto';
import { canRefund } from './ChannelRefunds';
import { SalesChannelsService } from './SalesChannels.service';
import type { ChannelConnector } from './ChannelConnector';

export type ChannelRequest = Request & { ability: Ability };

/** Requires the same native creation permissions as an interactive invoice and payment. */
function canPost({ ability }: ChannelRequest): boolean {
  return (
    ability.can(SaleInvoiceAction.Create, AbilitySubject.SaleInvoice) &&
    ability.can(PaymentReceiveAction.Create, AbilitySubject.PaymentReceive)
  );
}

export abstract class ChannelOperations {
  /** Binds every inherited route to the provider selected by its controller. */
  protected constructor(
    protected readonly channels: SalesChannelsService,
    private readonly connector: ChannelConnector,
  ) {}

  /** Returns the latest store preview without contacting the provider. */
  @ApiOkResponse({ type: SalesChannelDto })
  @Get()
  getChannel(@Req() request: ChannelRequest) {
    return this.channels.getChannel(
      canPost(request),
      this.connector,
      canRefund(request.ability),
    );
  }

  /** Pauses, resumes or disconnects the store without deleting import history. */
  @ApiOkResponse({ type: SalesChannelDto })
  @Post('status')
  @HttpCode(200)
  async changeStatus(
    @Body() body: ChannelStatusDto,
    @Req() request: ChannelRequest,
  ) {
    await this.channels.changeStatus(body, this.connector);
    return this.getChannel(request);
  }

  /** Saves verified account, customer and tax mappings. */
  @ApiOkResponse({ type: SalesChannelDto })
  @Put('mappings')
  async saveMappings(
    @Body() body: ChannelMappingsDto,
    @Req() request: ChannelRequest,
  ) {
    await this.channels.saveMappings(body, this.connector);
    return this.getChannel(request);
  }

  /** Syncs a bounded window and applies refunds to previously approved sales. */
  @ApiOkResponse({ type: SalesChannelDto })
  @Post('preview')
  @HttpCode(200)
  async preview(
    @Body() body: ChannelPreviewDto,
    @Req() request: ChannelRequest,
  ) {
    await this.channels.preview(body, this.connector);
    return this.getChannel(request);
  }

  /** Excludes or restores a selection of unposted orders in one transaction. */
  @ApiOkResponse({ type: SalesChannelDto })
  @Post('records/bulk-action')
  @HttpCode(200)
  async bulkAction(
    @Body() body: ChannelBulkActionDto,
    @Req() request: ChannelRequest,
  ) {
    await this.channels.bulkAction(body, this.connector);
    return this.getChannel(request);
  }

  /** Applies a reviewed order action or confirms an actual manual return of funds. */
  @ApiOkResponse({ type: SalesChannelDto })
  @Post('records/:id/action')
  @HttpCode(200)
  async act(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: ChannelActionDto,
    @Req() request: ChannelRequest,
  ) {
    if (body.action === 'post' && !canPost(request)) {
      throw new ForbiddenException(
        'Creating invoices and payments requires both permissions.',
      );
    }
    await this.channels.act(
      id,
      body,
      this.connector,
      canRefund(request.ability),
    );
    return this.getChannel(request);
  }
}
