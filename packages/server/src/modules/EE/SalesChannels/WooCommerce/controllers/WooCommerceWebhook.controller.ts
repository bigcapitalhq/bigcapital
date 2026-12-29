import {
  BadRequestException,
  Controller,
  HttpCode,
  Param,
  Post,
  RawBodyRequest,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import type { Request } from 'express';
import { SkipSerialize } from '@/common/decorators/SkipSerialize.decorator';
import { PublicRoute } from '@/modules/Auth/guards/jwt.guard';
import { ConnectorLicenseGuard } from '../../ConnectorLicenseGuard';
import { WooCommerceWebhooksService } from '../services/WooCommerceWebhooks.service';

@ApiExcludeController()
@Controller('sales-channels/woocommerce/webhooks')
@UseGuards(ConnectorLicenseGuard)
export class WooCommerceWebhookController {
  /**
   * Receives store requests without a browser session.
   */
  constructor(private readonly webhooks: WooCommerceWebhooksService) {}

  /**
   * Separates the initial form ping from signed JSON order notifications.
   */
  @Post(':route')
  @PublicRoute()
  @SkipSerialize()
  @HttpCode(200)
  async receive(
    @Param('route') route: string,
    @Req() req: RawBodyRequest<Request>,
  ) {
    const raw = req.rawBody;
    const signature = req.get('X-WC-Webhook-Signature');
    if (!signature && req.is('application/x-www-form-urlencoded')) {
      const match =
        raw && /^webhook_id=([1-9][0-9]{0,15})$/.exec(raw.toString());
      if (!match)
        throw new BadRequestException('Invalid WooCommerce webhook ping.');
      await this.webhooks.ping(route, match[1]);
    } else {
      if (!req.is('application/json'))
        throw new BadRequestException(
          'Invalid WooCommerce order notification.',
        );
      await this.webhooks.receive(
        route,
        raw,
        signature,
        req.get('X-WC-Webhook-Topic'),
        req.get('X-WC-Webhook-ID'),
      );
    }
    return { success: true };
  }
}
