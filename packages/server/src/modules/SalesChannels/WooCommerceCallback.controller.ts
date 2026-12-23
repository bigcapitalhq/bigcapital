import { Body, Controller, Header, HttpCode, Post } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import { SkipSerialize } from '@/common/decorators/SkipSerialize.decorator';
import { AuthThrottle } from '../App/AppThrottle.throttlers';
import { PublicRoute } from '../Auth/guards/jwt.guard';
import { WooCommerceAuthorizationService } from './WooCommerceAuthorization.service';

@ApiExcludeController()
@Controller('sales-channels/woocommerce/authorize')
export class WooCommerceCallbackController {
  /** Exposes only short-lived approval state to unauthenticated WooCommerce requests. */
  constructor(
    private readonly authorization: WooCommerceAuthorizationService,
  ) {}

  /** Acknowledges an accepted key pair with the HTTP 200 WooCommerce requires. */
  @Post('callback')
  @PublicRoute()
  @AuthThrottle()
  @SkipSerialize()
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  async receive(@Body() body: unknown) {
    await this.authorization.receive(body);
    return { success: true };
  }
}
