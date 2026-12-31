import {
  Controller,
  Headers,
  HttpCode,
  Post,
  Req,
  type RawBodyRequest,
} from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import type { Request } from 'express';
import { SkipSerialize } from '@/common/decorators/SkipSerialize.decorator';
import { PublicRoute } from '@/modules/Auth/guards/jwt.guard';
import { InboxDeliveryService } from './InboxDelivery.service';
import { ResendReceiving } from './ResendReceiving.service';

@PublicRoute()
@SkipSerialize()
@ApiExcludeController()
@Controller('webhooks/resend/document-inbox')
export class ResendReceivingController {
  /** Use an independent signing secret for inbound document mail. */
  constructor(
    private readonly resend: ResendReceiving,
    private readonly delivery: InboxDeliveryService,
  ) {}

  /** Verify the signed event and acknowledge it only after receipt and enqueue succeed. */
  @Post()
  @HttpCode(200)
  async receive(
    @Req() request: RawBodyRequest<Request>,
    @Headers('svix-id') id: string,
    @Headers('svix-timestamp') timestamp: string,
    @Headers('svix-signature') signature: string,
  ) {
    const mail = this.resend.verify(request.rawBody, id, timestamp, signature);
    if (mail) await this.delivery.receive(mail);
    return { received: true };
  }
}
