import { randomBytes } from 'node:crypto';
import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Header,
  Headers,
  HttpCode,
  Post,
  Query,
  RawBodyRequest,
  Req,
  Res,
  ServiceUnavailableException,
  UseGuards,
} from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import { Matches } from 'class-validator';
import type { Request, Response } from 'express';
import { SkipSerialize } from '@/common/decorators/SkipSerialize.decorator';
import { AuthThrottle } from '@/modules/App/AppThrottle.throttlers';
import { PublicRoute } from '@/modules/Auth/guards/jwt.guard';
import { ConnectorLicenseGuard } from '../ConnectorLicenseGuard';
import { ShopifyApi, validShop } from './ShopifyApi';
import { shopifyAppPage } from './ShopifyAppPage';
import { ShopifyPairingService } from './ShopifyPairing.service';
import { ShopifyUninstallService } from './ShopifyUninstall.service';

class PairingCode {
  static readonly redactValidationValues = true;
  @Matches(/^[A-Z0-9]{8}$/)
  code: string;
}

@ApiExcludeController()
@Controller('sales-channels/shopify')
@PublicRoute()
@SkipSerialize()
export class ShopifyAppController {
  /** Separates Shopify-authenticated requests from Bigcapital workspace sessions. */
  constructor(
    private readonly api: ShopifyApi,
    private readonly pairing: ShopifyPairingService,
    private readonly uninstall: ShopifyUninstallService,
  ) {}

  /** Serves a credential-free app shell with embedding restricted to Shopify Admin. */
  @Get('app')
  @UseGuards(ConnectorLicenseGuard)
  @Header('Cache-Control', 'no-store')
  @Header('Referrer-Policy', 'no-referrer')
  page(@Query('shop') shop: string, @Res() res: Response) {
    if (!this.api.isConfigured())
      throw new ServiceUnavailableException('Shopify is not configured.');
    if (!validShop(shop))
      throw new BadRequestException('Open the app from Shopify Admin.');
    const nonce = randomBytes(18).toString('base64');
    res.setHeader(
      'Content-Security-Policy',
      `frame-ancestors https://${shop} https://admin.shopify.com; base-uri 'none'; object-src 'none'; script-src 'nonce-${nonce}' https://cdn.shopify.com; style-src 'nonce-${nonce}'; form-action 'none'`,
    );
    res.type('html').send(shopifyAppPage(this.api.clientId(), nonce));
  }

  /** Verifies the signed App Bridge session before enabling interaction. */
  @Post('app/session')
  @UseGuards(ConnectorLicenseGuard)
  @AuthThrottle()
  @Header('Cache-Control', 'no-store')
  @HttpCode(200)
  async session(@Headers('authorization') authorization: string) {
    const { shop } = await this.api.authenticate(authorization);
    return { shop };
  }

  /** Displays only the pairing destination to the authenticated shop owner. */
  @Post('app/inspect')
  @UseGuards(ConnectorLicenseGuard)
  @AuthThrottle()
  @Header('Cache-Control', 'no-store')
  @HttpCode(200)
  inspect(
    @Headers('authorization') authorization: string,
    @Body() body: PairingCode,
  ) {
    return this.pairing.inspect(body.code, authorization);
  }

  /** Records owner consent without exposing credentials to either UI. */
  @Post('app/approve')
  @UseGuards(ConnectorLicenseGuard)
  @AuthThrottle()
  @Header('Cache-Control', 'no-store')
  @HttpCode(200)
  async approve(
    @Headers('authorization') authorization: string,
    @Body() body: PairingCode,
  ) {
    await this.pairing.approve(body.code, authorization);
    return { approved: true };
  }

  /** Acknowledges signed uninstalls after revoking local access, even if the license expired. */
  @Post('webhooks/uninstalled')
  @HttpCode(200)
  async uninstalled(@Req() req: RawBodyRequest<Request>) {
    await this.uninstall.receive(req.rawBody, req.headers);
    return { received: true };
  }
}
