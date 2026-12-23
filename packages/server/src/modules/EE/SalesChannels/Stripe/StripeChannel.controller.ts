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
import { Features } from '@/common/types/Features';
import { AuthThrottle } from '@/modules/App/AppThrottle.throttlers';
import { FeatureGuard } from '@/modules/EE/FeatureGuard';
import { AuthorizationGuard } from '@/modules/Roles/Authorization.guard';
import { PermissionGuard } from '@/modules/Roles/Permission.guard';
import { RequirePermission } from '@/modules/Roles/RequirePermission.decorator';
import { AbilitySubject } from '@/modules/Roles/Roles.types';
import { SalesChannelDto } from '@/modules/SalesChannels/SalesChannel.dto';
import {
  ChannelOperations,
  type ChannelRequest,
} from '@/modules/SalesChannels/SalesChannels.controller';
import { SalesChannelsService } from '@/modules/SalesChannels/SalesChannels.service';
import { PreferencesAction } from '@/modules/Settings/Settings.types';
import { ConnectStripeChannelDto } from './StripeChannel.dto';
import { StripeConnector } from './StripeConnector';

@Controller('sales-channels/stripe')
@ApiTags('Sales channels')
@ApiCommonHeaders()
@UseGuards(
  AuthorizationGuard,
  PermissionGuard,
  FeatureGuard(Features.STRIPE_SALES_CHANNEL),
)
@RequirePermission(PreferencesAction.Mutate, AbilitySubject.Preferences)
export class StripeChannelController extends ChannelOperations {
  /** Binds every register operation to the workspace's Stripe sales channel. */
  constructor(
    channels: SalesChannelsService,
    private readonly stripe: StripeConnector,
  ) {
    super(channels, stripe);
  }

  /** Verifies and stores a restricted key without returning it to the browser. */
  @Post('connect')
  @AuthThrottle()
  @Header('Cache-Control', 'no-store')
  @ApiOkResponse({ type: SalesChannelDto })
  @HttpCode(200)
  async connect(
    @Body() body: ConnectStripeChannelDto,
    @Req() request: ChannelRequest,
  ) {
    await this.stripe.connect(body);
    return this.getChannel(request);
  }
}
