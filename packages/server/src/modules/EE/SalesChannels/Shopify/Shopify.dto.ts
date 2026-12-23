import { ApiProperty } from '@nestjs/swagger';
import { Matches } from 'class-validator';
import { ChannelVersionDto } from '@/modules/SalesChannels/SalesChannel.dto';

export class ShopifyPairDto {
  @ApiProperty()
  code: string;
}

export class ShopifyShopDto {
  @ApiProperty()
  shop: string;
}

export class ConnectShopifyDto extends ChannelVersionDto {
  static readonly redactValidationValues = true;

  @ApiProperty({ writeOnly: true })
  @Matches(/^[A-Z0-9]{8}$/)
  code: string;
}
