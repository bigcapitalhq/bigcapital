import { Features } from '@/common/types/Features';
import { FeatureGuard } from '@/modules/EE/FeatureGuard';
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
import { SalesChannelsService } from '@/modules/SalesChannels/SalesChannels.service';
import { SalesChannelDto } from '@/modules/SalesChannels/SalesChannel.dto';
import {
  AuthorizeWooCommerceDto,
  WooCommerceAuthorizationDto,
  FinishWooCommerceDto,
  ConnectWooCommerceDto,
} from './WooCommerce.dto';
import { WooCommerceConnector } from './WooCommerceConnector';

@Controller('sales-channels/woocommerce')
@ApiTags('Sales channels')
@ApiCommonHeaders()
@UseGuards(
  AuthorizationGuard,
  PermissionGuard,
  FeatureGuard(Features.WOOCOMMERCE),
)
@RequirePermission(PreferencesAction.Mutate, AbilitySubject.Preferences)
export class SalesChannelsController extends ChannelOperations {
  /** Binds channel management to the authenticated workspace. */
  constructor(
    channels: SalesChannelsService,
    private readonly woo: WooCommerceConnector,
  ) {
    super(channels, woo);
  }

  /** Creates a short-lived, read-only WooCommerce approval for the current user. */
  @ApiOkResponse({ type: WooCommerceAuthorizationDto })
  @Post('authorize')
  @AuthThrottle()
  @Header('Cache-Control', 'no-store')
  @HttpCode(200)
  authorize(@Body() body: AuthorizeWooCommerceDto) {
    return this.woo.authorize(body);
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
    await this.woo.finishAuthorization(body);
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
    await this.woo.connect(body);
    return this.getChannel(request);
  }
}
