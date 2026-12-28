import {
  Body,
  Controller,
  Header,
  HttpCode,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { ApiCommonHeaders } from '@/common/decorators/ApiCommonHeaders';
import { AuthThrottle } from '@/modules/App/AppThrottle.throttlers';
import { FeatureGuard } from '@/modules/EE/FeatureGuard';
import { AuthorizationGuard } from '@/modules/Roles/Authorization.guard';
import { PermissionGuard } from '@/modules/Roles/Permission.guard';
import { RequirePermission } from '@/modules/Roles/RequirePermission.decorator';
import { AbilitySubject } from '@/modules/Roles/Roles.types';
import { SalesChannelDto } from '@/modules/SalesChannels/SalesChannel.dto';
import { SalesChannelsApplication } from '@/modules/SalesChannels/SalesChannelsApplication.service';
import { PreferencesAction } from '@/modules/Settings/Settings.types';
import {
  ChannelOperations,
  type ChannelRequest,
} from '../../shared/controllers/ChannelOperations';
import { ChannelPreferencesService } from '../../shared/preferences/ChannelPreferences.service';
import { ChannelSyncService } from '../../shared/sync/ChannelSync.service';
import {
  AuthorizeWooCommerceDto,
  WooCommerceAuthorizationDto,
  WooCommercePreferencesDto,
  FinishWooCommerceDto,
} from '../dtos/WooCommerce.dto';
import { WooCommerceConnector } from '../WooCommerceConnector';
import { wooCommerceProvider } from '../WooCommerceRules';

@Controller('sales-channels/woocommerce')
@ApiTags('Sales channels')
@ApiCommonHeaders()
@UseGuards(
  AuthorizationGuard,
  PermissionGuard,
  FeatureGuard(wooCommerceProvider.feature),
)
@RequirePermission(PreferencesAction.Mutate, AbilitySubject.Preferences)
export class SalesChannelsController extends ChannelOperations(
  WooCommercePreferencesDto,
) {
  /**
   * Binds channel management to the authenticated workspace.
   */
  constructor(
    channels: SalesChannelsApplication,
    private readonly woo: WooCommerceConnector,
    orderSync: ChannelSyncService,
    preferences: ChannelPreferencesService,
  ) {
    super(channels, woo, orderSync, preferences);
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
