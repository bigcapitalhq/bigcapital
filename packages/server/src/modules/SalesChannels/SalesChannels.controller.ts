import type { Ability } from '@casl/ability';
import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  Header,
  HttpCode,
  Param,
  ParseIntPipe,
  Post,
  Put,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiOkResponse, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { ApiCommonHeaders } from '@/common/decorators/ApiCommonHeaders';
import { AuthorizationGuard } from '../Roles/Authorization.guard';
import { PermissionGuard } from '../Roles/Permission.guard';
import { RequirePermission } from '../Roles/RequirePermission.decorator';
import { AbilitySubject } from '../Roles/Roles.types';
import { PreferencesAction } from '../Settings/Settings.types';
import { SaleInvoiceAction } from '../SaleInvoices/SaleInvoice.types';
import { PaymentReceiveAction } from '../PaymentReceived/types/PaymentReceived.types';
import { AuthThrottle } from '../App/AppThrottle.throttlers';
import {
  AuthorizeWooCommerceDto,
  WooCommerceAuthorizationDto,
  FinishWooCommerceDto,
  ChannelActionDto,
  ChannelMappingsDto,
  ChannelPreviewDto,
  ChannelStatusDto,
  ConnectWooCommerceDto,
  SalesChannelDto,
} from './SalesChannel.dto';
import { SalesChannelsService } from './SalesChannels.service';

type ChannelRequest = Request & { ability: Ability };

/** Requires the same native creation permissions as an interactive invoice and payment. */
function canPost({ ability }: ChannelRequest): boolean {
  return (
    ability.can(SaleInvoiceAction.Create, AbilitySubject.SaleInvoice) &&
    ability.can(PaymentReceiveAction.Create, AbilitySubject.PaymentReceive)
  );
}

@Controller('sales-channels/woocommerce')
@ApiTags('Sales channels')
@ApiCommonHeaders()
@UseGuards(AuthorizationGuard, PermissionGuard)
@RequirePermission(PreferencesAction.Mutate, AbilitySubject.Preferences)
export class SalesChannelsController {
  /** Binds channel management to the authenticated workspace. */
  constructor(private readonly channels: SalesChannelsService) {}

  /** Returns the latest store preview without contacting WooCommerce. */
  @ApiOkResponse({ type: SalesChannelDto })
  @Get()
  getChannel(@Req() request: ChannelRequest) {
    return this.channels.getChannel(canPost(request));
  }

  /** Creates a short-lived, read-only WooCommerce approval for the current user. */
  @ApiOkResponse({ type: WooCommerceAuthorizationDto })
  @Post('authorize')
  @AuthThrottle()
  @Header('Cache-Control', 'no-store')
  @HttpCode(200)
  authorize(@Body() body: AuthorizeWooCommerceDto) {
    return this.channels.authorize(body);
  }

  /** Finalizes a browser return under the same workspace permissions as a manual connection. */
  @ApiOkResponse({ type: SalesChannelDto })
  @Post('authorize/finish')
  @AuthThrottle()
  @HttpCode(200)
  async finishAuthorization(
    @Body() body: FinishWooCommerceDto,
    @Req() request: ChannelRequest,
  ) {
    await this.channels.finishAuthorization(body);
    return this.getChannel(request);
  }

  /** Tests and stores the read credentials for this organization's store. */
  @ApiOkResponse({ type: SalesChannelDto })
  @Post('connect')
  @AuthThrottle()
  @HttpCode(200)
  async connect(
    @Body() body: ConnectWooCommerceDto,
    @Req() request: ChannelRequest,
  ) {
    await this.channels.connect(body);
    return this.getChannel(request);
  }

  /** Pauses, resumes or disconnects the store without deleting import history. */
  @ApiOkResponse({ type: SalesChannelDto })
  @Post('status')
  @HttpCode(200)
  async changeStatus(
    @Body() body: ChannelStatusDto,
    @Req() request: ChannelRequest,
  ) {
    await this.channels.changeStatus(body);
    return this.getChannel(request);
  }

  /** Saves verified account, customer and tax mappings. */
  @ApiOkResponse({ type: SalesChannelDto })
  @Put('mappings')
  async saveMappings(
    @Body() body: ChannelMappingsDto,
    @Req() request: ChannelRequest,
  ) {
    await this.channels.saveMappings(body);
    return this.getChannel(request);
  }

  /** Stages a bounded import window without writing to the books. */
  @ApiOkResponse({ type: SalesChannelDto })
  @Post('preview')
  @HttpCode(200)
  async preview(
    @Body() body: ChannelPreviewDto,
    @Req() request: ChannelRequest,
  ) {
    await this.channels.preview(body);
    return this.getChannel(request);
  }

  /** Approves, excludes or restores a specific reviewed order. */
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
    await this.channels.act(id, body);
    return this.getChannel(request);
  }
}
