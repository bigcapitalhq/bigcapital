import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsDateString,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Length,
  Matches,
  Min,
  ValidateNested,
} from 'class-validator';

export class ChannelVersionDto {
  @ApiProperty()
  @IsInt()
  @Min(0)
  version: number;
}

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

export class AuthorizeWooCommerceDto extends ChannelVersionDto {
  static readonly redactValidationValues = true;

  @ApiProperty()
  @IsString()
  @Length(1, 1024)
  storeUrl: string;

  @ApiProperty()
  @IsString()
  @Length(1, 100)
  @Matches(/^[^<>\p{Cc}]+$/u)
  name: string;
}

export class WooCommerceAuthorizationDto {
  @ApiProperty()
  authorizationUrl: string;

  @ApiProperty()
  flowId: string;

  @ApiProperty()
  verifier: string;
}

export class FinishWooCommerceDto {
  static readonly redactValidationValues = true;

  @ApiProperty()
  @Matches(/^[a-f0-9]{64}$/)
  flowId: string;

  @ApiProperty({ writeOnly: true })
  @Matches(/^[a-f0-9]{64}$/)
  verifier: string;

  @ApiProperty()
  @IsBoolean()
  approved: boolean;
}

export class ConnectWooCommerceDto extends AuthorizeWooCommerceDto {
  @ApiProperty({ writeOnly: true })
  @Matches(/^ck_[a-f0-9]{40}$/i)
  consumerKey: string;

  @ApiProperty({ writeOnly: true })
  @Matches(/^cs_[a-f0-9]{40}$/i)
  consumerSecret: string;
}

export class ChannelStatusDto extends ChannelVersionDto {
  @ApiProperty({ enum: ['connected', 'paused', 'disconnected'] })
  @IsIn(['connected', 'paused', 'disconnected'])
  status: 'connected' | 'paused' | 'disconnected';
}

export class ChannelPreviewDto {
  @ApiProperty({ format: 'date' })
  @IsDateString({ strict: true })
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  fromDate: string;

  @ApiProperty({ format: 'date' })
  @IsDateString({ strict: true })
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  toDate: string;
}

export class ChannelActionDto {
  @ApiProperty()
  @Matches(/^[a-f0-9]{64}$/)
  revision: string;

  @ApiProperty({ enum: ['post', 'exclude', 'restore'] })
  @IsIn(['post', 'exclude', 'restore'])
  action: 'post' | 'exclude' | 'restore';

  @ApiPropertyOptional()
  @IsBoolean()
  @IsOptional()
  confirmed?: boolean;
}

export class ChannelGatewayDto {
  @ApiProperty()
  @Matches(/^[a-zA-Z0-9_.-]{1,100}$/)
  method: string;

  @ApiProperty()
  @IsInt()
  @Min(1)
  clearingAccountId: number;
}

export class ChannelTaxDto {
  @ApiProperty()
  @Matches(/^(?:[1-9]\d{0,15}|s[a-f0-9]{32})$/)
  rateId: string;

  @ApiProperty()
  @IsInt()
  @Min(1)
  taxRateId: number;
}

export class ChannelMappingsDto extends ChannelVersionDto {
  @ApiProperty()
  @IsInt()
  @Min(1)
  customerId: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(1)
  branchId?: number;

  @ApiProperty()
  @IsInt()
  @Min(1)
  salesAccountId: number;

  @ApiProperty()
  @IsInt()
  @Min(1)
  shippingAccountId: number;

  @ApiProperty()
  @IsInt()
  @Min(1)
  feeAccountId: number;

  @ApiProperty({ type: [ChannelGatewayDto] })
  @IsArray()
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => ChannelGatewayDto)
  gateways: ChannelGatewayDto[];

  @ApiProperty({ type: [ChannelTaxDto] })
  @IsArray()
  @ArrayMaxSize(250)
  @ValidateNested({ each: true })
  @Type(() => ChannelTaxDto)
  taxes: ChannelTaxDto[];

  @ApiProperty()
  @IsBoolean()
  confirmNonInventory: boolean;
}

export class ChannelLineDto {
  @ApiProperty()
  kind: 'product' | 'shipping' | 'fee';

  @ApiProperty()
  description: string;

  @ApiProperty()
  quantity: number;

  @ApiProperty()
  amount: number;

  @ApiProperty()
  tax: number;

  @ApiPropertyOptional()
  rateId?: string;
}

export class ChannelRecordDto {
  @ApiPropertyOptional({
    type: 'object',
    additionalProperties: { type: 'string' },
  })
  taxLabels?: Record<string, string>;

  @ApiProperty()
  id: number;

  @ApiProperty()
  orderId: string;

  @ApiProperty()
  number: string;

  @ApiProperty()
  sourceStatus: string;

  @ApiProperty()
  status: 'ready' | 'waiting' | 'review' | 'posted' | 'excluded';

  @ApiProperty()
  date: string;

  @ApiProperty()
  currency: string;

  @ApiProperty()
  total: number;

  @ApiProperty()
  tax: number;

  @ApiProperty()
  refundTotal: number;

  @ApiProperty()
  method: string;

  @ApiProperty()
  transactionId: string;

  @ApiProperty()
  revision: string;

  @ApiProperty({ type: [String] })
  issues: string[];

  @ApiProperty({ type: [ChannelLineDto] })
  lines: ChannelLineDto[];

  @ApiPropertyOptional()
  invoiceId?: number;

  @ApiPropertyOptional()
  paymentId?: number;
}

export class SalesChannelDto {
  @ApiPropertyOptional({ enum: ['woocommerce', 'shopify'] })
  provider?: 'woocommerce' | 'shopify';

  @ApiPropertyOptional()
  timezone?: string;

  @ApiPropertyOptional()
  installationUrl?: string;

  @ApiProperty()
  configured: boolean;

  @ApiProperty()
  authorizationAvailable: boolean;

  @ApiProperty()
  status: 'disconnected' | 'connected' | 'paused';

  @ApiProperty()
  storeUrl: string;

  @ApiProperty()
  name: string;

  @ApiProperty()
  currency: string;

  @ApiProperty()
  canPost: boolean;

  @ApiProperty()
  version: number;

  @ApiPropertyOptional()
  lastSyncAt?: string;

  @ApiPropertyOptional({ type: ChannelMappingsDto })
  mappings?: ChannelMappingsDto;

  @ApiProperty({ type: [ChannelRecordDto] })
  records: ChannelRecordDto[];
}
