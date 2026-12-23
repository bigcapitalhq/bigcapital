import { createHmac, timingSafeEqual } from 'node:crypto';
import {
  BadRequestException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ClsService } from 'nestjs-cls';
import { z } from 'zod';
import { TenantModel } from '@/modules/System/models/TenantModel';
import { ShopifyInstallation } from '../../models/ShopifyInstallation';
import { ShopifyConnectionService } from './ShopifyConnection.service';
import { validShop } from './ShopifyApi';

const payload = z.object({
  id: z.number().int().positive().safe(),
  myshopify_domain: z.string().nullish(),
});

@Injectable()
export class ShopifyUninstallService {
  /** Resolves shop ownership independently of any workspace header on a webhook. */
  constructor(
    private readonly config: ConfigService,
    private readonly cls: ClsService,
    private readonly connection: ShopifyConnectionService,
  ) {}

  /** Verifies Shopify's signature over the unmodified request bytes. */
  private verify(raw: Buffer, signature: string) {
    const secret = this.config.get<string>('SHOPIFY_CLIENT_SECRET');
    if (!secret || !raw || !signature) throw new UnauthorizedException();
    const expected = createHmac('sha256', secret).update(raw).digest('base64');
    const supplied = Buffer.from(signature);
    if (
      supplied.length !== expected.length ||
      !timingSafeEqual(supplied, Buffer.from(expected))
    )
      throw new UnauthorizedException();
  }

  /** Disconnects the current generation once and ignores deliveries predating a reinstall. */
  async receive(
    raw: Buffer,
    headers: Record<string, string | string[] | undefined>,
  ) {
    this.verify(raw, String(headers['x-shopify-hmac-sha256'] ?? ''));
    const parsed = payload.safeParse(JSON.parse(raw.toString('utf8')));
    const triggered = Date.parse(String(headers['x-shopify-triggered-at']));
    const shop = headers['x-shopify-shop-domain'];
    if (
      !parsed.success ||
      !validShop(shop) ||
      (parsed.data.myshopify_domain != null &&
        parsed.data.myshopify_domain !== shop) ||
      headers['x-shopify-topic'] !== 'app/uninstalled' ||
      !Number.isFinite(triggered)
    )
      throw new BadRequestException('Invalid Shopify uninstall event.');
    const shopId = 'gid://shopify/Shop/' + parsed.data.id;
    const binding = await ShopifyInstallation.query().findOne({ shopId });
    if (!binding || triggered < binding.connectedAtMs) return;
    const tenant = await TenantModel.query().findById(binding.tenantId);
    if (!tenant) return;
    const isolated = {
      ...this.cls.get(),
      userId: undefined,
      organizationId: tenant.organizationId,
    };
    await this.cls.runWith(
      isolated,
      /** Resolve the tenant connection inside the verified installation's workspace. */
      () =>
        this.connection.remove(tenant.id, { generation: binding.generation }),
    );
  }
}
