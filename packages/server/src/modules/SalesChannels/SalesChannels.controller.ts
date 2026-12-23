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
  ChannelVersionDto,
  ConnectShopifyDto,
  ShopifyPairDto,
  ShopifyShopDto,
  ChannelMappingsDto,
  ChannelPreviewDto,
  ChannelStatusDto,
  ConnectWooCommerceDto,
  SalesChannelDto,
} from './SalesChannel.dto';
import { SalesChannelsService } from './SalesChannels.service';

import { ShopifyConnectionService } from './providers/shopify/ShopifyConnection.service';
import type { SalesChannelProvider } from './models/SalesChannel';

type ChannelRequest = Request & { ability: Ability };

/** Requires the same native creation permissions as an interactive invoice and payment. */
function canPost({ ability }: ChannelRequest): boolean {
  return (
    ability.can(SaleInvoiceAction.Create, AbilitySubject.SaleInvoice) &&
    ability.can(PaymentReceiveAction.Create, AbilitySubject.PaymentReceive)
  );
}

abstract class ChannelOperations {
  /** Binds every inherited route to the provider selected by its controller. */
  protected constructor(
    protected readonly channels: SalesChannelsService,
    private readonly provider: SalesChannelProvider,
  ) {}

  /** Returns the latest store preview without contacting the provider. */
  @ApiOkResponse({ type: SalesChannelDto })
  @Get()
  getChannel(@Req() request: ChannelRequest) {
    return this.channels.getChannel(canPost(request), this.provider);
  }

  /** Pauses, resumes or disconnects the store without deleting import history. */
  @ApiOkResponse({ type: SalesChannelDto })
  @Post('status')
  @HttpCode(200)
  async changeStatus(
    @Body() body: ChannelStatusDto,
    @Req() request: ChannelRequest,
  ) {
    await this.channels.changeStatus(body, this.provider);
    return this.getChannel(request);
  }

  /** Saves verified account, customer and tax mappings. */
  @ApiOkResponse({ type: SalesChannelDto })
  @Put('mappings')
  async saveMappings(
    @Body() body: ChannelMappingsDto,
    @Req() request: ChannelRequest,
  ) {
    await this.channels.saveMappings(body, this.provider);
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
    await this.channels.preview(body, this.provider);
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
    await this.channels.act(id, body, this.provider);
    return this.getChannel(request);
  }
}

@Controller('sales-channels/woocommerce')
@ApiTags('Sales channels')
@ApiCommonHeaders()
@UseGuards(AuthorizationGuard, PermissionGuard)
@RequirePermission(PreferencesAction.Mutate, AbilitySubject.Preferences)
export class SalesChannelsController extends ChannelOperations {
  /** Binds channel management to the authenticated workspace. */
  constructor(channels: SalesChannelsService) {
    super(channels, 'woocommerce');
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
}

@Controller('sales-channels/shopify')
@ApiTags('Sales channels')
@ApiCommonHeaders()
@UseGuards(AuthorizationGuard, PermissionGuard)
@RequirePermission(PreferencesAction.Mutate, AbilitySubject.Preferences)
export class ShopifyChannelController extends ChannelOperations {
  /** Requires the same native permissions for both channel providers. */
  constructor(
    channels: SalesChannelsService,
    private readonly connection: ShopifyConnectionService,
  ) {
    super(channels, 'shopify');
  }

  /** Issues a temporary code bound to this administrator and organization. */
  @Post('pair')
  @AuthThrottle()
  @Header('Cache-Control', 'no-store')
  @ApiOkResponse({ type: ShopifyPairDto })
  @HttpCode(200)
  pair(@Body() body: ChannelVersionDto) {
    return this.connection.start(body.version);
  }

  /** Shows the authenticated shop domain before the administrator confirms. */
  @Post('pair/check')
  @AuthThrottle()
  @Header('Cache-Control', 'no-store')
  @ApiOkResponse({ type: ShopifyShopDto })
  @HttpCode(200)
  check(@Body() body: ConnectShopifyDto) {
    return this.connection.check(body);
  }

  /** Consumes a matching owner approval and returns the new connection. */
  @Post('connect')
  @AuthThrottle()
  @ApiOkResponse({ type: SalesChannelDto })
  @HttpCode(200)
  async connect(
    @Body() body: ConnectShopifyDto,
    @Req() request: ChannelRequest,
  ) {
    await this.connection.connect(body);
    return this.getChannel(request);
  }
}
