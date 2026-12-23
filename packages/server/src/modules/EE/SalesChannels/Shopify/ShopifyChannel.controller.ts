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
import {
  ChannelVersionDto,
  SalesChannelDto,
} from '@/modules/SalesChannels/SalesChannel.dto';
import {
  ConnectShopifyDto,
  ShopifyPairDto,
  ShopifyShopDto,
} from './Shopify.dto';
import { ShopifyConnector } from './ShopifyConnector';
import { ShopifyConnectionService } from './ShopifyConnection.service';

@Controller('sales-channels/shopify')
@ApiTags('Sales channels')
@ApiCommonHeaders()
@UseGuards(AuthorizationGuard, PermissionGuard, FeatureGuard(Features.SHOPIFY))
@RequirePermission(PreferencesAction.Mutate, AbilitySubject.Preferences)
export class ShopifyChannelController extends ChannelOperations {
  /** Requires the same native permissions for both channel providers. */
  constructor(
    channels: SalesChannelsService,
    private readonly connection: ShopifyConnectionService,
    connector: ShopifyConnector,
  ) {
    super(channels, connector);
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
