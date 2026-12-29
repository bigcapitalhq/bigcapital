import { ItemAction } from '@/interfaces/Item';
import { CustomerAction } from '@/modules/Customers/types/Customers.types';
import { FeatureGuard } from '@/modules/EE/FeatureGuard';
import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  Post,
  Put,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { ApiCommonHeaders } from '@/common/decorators/ApiCommonHeaders';
import { AuthorizationGuard } from '@/modules/Roles/Authorization.guard';
import { PermissionGuard } from '@/modules/Roles/Permission.guard';
import { RequirePermission } from '@/modules/Roles/RequirePermission.decorator';
import { AbilitySubject } from '@/modules/Roles/Roles.types';
import { PreferencesAction } from '@/modules/Settings/Settings.types';
import { AuthThrottle } from '@/modules/App/AppThrottle.throttlers';
import {
  ChannelOperations,
  type ChannelRequest,
} from '@/modules/SalesChannels/SalesChannels.controller';
import { SalesChannelsApplication } from '@/modules/SalesChannels/SalesChannelsApplication.service';
import { canPost } from '@/modules/SalesChannels/ChannelPayments';
import {
  SalesChannelDto,
  ChannelTargetDto,
  SalesChannelConnectionsDto,
} from '@/modules/SalesChannels/SalesChannel.dto';
import {
  AuthorizeWooCommerceDto,
  WooCommerceAuthorizationDto,
  WooCommercePreferencesDto,
  FinishWooCommerceDto,
} from '../dtos/WooCommerce.dto';
import { WooCommerceConnector } from '../WooCommerceConnector';
import { wooCommerceProvider } from '../WooCommerceRules';
import { ChannelSyncService } from '../../shared/sync/ChannelSync.service';

@Controller('sales-channels/woocommerce')
@ApiTags('Sales channels')
@ApiCommonHeaders()
@UseGuards(
  AuthorizationGuard,
  PermissionGuard,
  FeatureGuard(wooCommerceProvider.feature),
)
@RequirePermission(PreferencesAction.Mutate, AbilitySubject.Preferences)
export class SalesChannelsController extends ChannelOperations {
  /**
   * Binds channel management to the authenticated workspace.
   */
  constructor(
    channels: SalesChannelsApplication,
    private readonly woo: WooCommerceConnector,
    private readonly orderSync: ChannelSyncService,
  ) {
    super(channels, woo);
  }

  /**
   * Lists available stores and approval readiness without opening any register.
   */
  @ApiOkResponse({ type: SalesChannelConnectionsDto })
  @Get('connections')
  connections() {
    return this.channels.connections(this.woo);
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
    const channelId = await this.orderSync.syncNow(this.woo, body?.channelId);
    return this.register(request, channelId);
  }

  /**
   * Saves the store's history, automatic posting, tracking and stock preferences together.
   */
  @ApiOkResponse({ type: SalesChannelDto })
  @Put('preferences')
  async savePreferences(
    @Body() body: WooCommercePreferencesDto,
    @Req() request: ChannelRequest,
  ) {
    const channelId = await this.woo.savePreferences(body, {
      canPost: canPost(request.ability),
      canCreateItems: request.ability.can(
        ItemAction.CREATE,
        AbilitySubject.Item,
      ),
      canCreateCustomers: request.ability.can(
        CustomerAction.Create,
        AbilitySubject.Customer,
      ),
    });
    return this.register(request, channelId);
  }

  /**
   * Creates a short-lived WooCommerce approval for order reads, webhooks and optional stock updates.
   */
  @ApiOkResponse({ type: WooCommerceAuthorizationDto })
  @Post('authorize')
  @AuthThrottle()
  @Header('Cache-Control', 'no-store')
  @HttpCode(200)
  authorize(
    @Body() body: AuthorizeWooCommerceDto,
    @Req() request: ChannelRequest,
  ) {
    return this.woo.authorize(body, request.get('origin'));
  }

  /**
   * Finalizes a browser return under the original workspace permissions and verifies the store credentials.
   */
  @ApiOkResponse({ type: SalesChannelDto })
  @Post('authorize/finish')
  @AuthThrottle()
  @HttpCode(200)
  async finishAuthorization(
    @Body() body: FinishWooCommerceDto,
    @Req() request: ChannelRequest,
  ) {
    const channelId = await this.woo.finishAuthorization(body, request.ability);
    return this.register(request, channelId);
  }
}
