import { ApiProperty } from '@nestjs/swagger';
import { Matches } from 'class-validator';
import { ChannelVersionDto } from '@/modules/SalesChannels/SalesChannel.dto';

export const restrictedKeyPattern = /^rk_(test|live)_[A-Za-z0-9]{16,255}$/;

export class ConnectStripeChannelDto extends ChannelVersionDto {
  static readonly redactValidationValues = true;

  @ApiProperty({
    writeOnly: true,
    description: 'Restricted Stripe API key for read-only Checkout access.',
  })
  @Matches(restrictedKeyPattern, {
    message: 'Enter a restricted Stripe API key.',
  })
  restrictedKey: string;
}
