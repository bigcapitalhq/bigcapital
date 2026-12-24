import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsDateString,
  IsIn,
  IsInt,
  IsObject,
  IsOptional,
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

const exclusionActions = ['exclude', 'restore'] as const;
const channelActions = [
  'post',
  ...exclusionActions,
  'syncRefunds',
  'confirmRefund',
] as const;

class ChannelRevisionDto {
  @ApiProperty()
  @Matches(/^[a-f0-9]{64}$/)
  revision: string;
}

export class ChannelSelectionDto extends ChannelRevisionDto {
  @ApiProperty()
  @IsInt()
  @Min(1)
  id: number;
}

export class ChannelBulkActionDto {
  @ApiProperty({ enum: [...exclusionActions] })
  @IsIn(exclusionActions)
  action: (typeof exclusionActions)[number];

  @ApiProperty({ type: [ChannelSelectionDto], minItems: 1, maxItems: 100 })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(100)
  @ArrayUnique(
    /** Each order can have only one reviewed revision in a selection. */
    (record: ChannelSelectionDto) => record?.id,
  )
  @IsObject({ each: true })
  @ValidateNested({ each: true })
  @Type(() => ChannelSelectionDto)
  records: ChannelSelectionDto[];
}

export class ChannelActionDto extends ChannelRevisionDto {
  @ApiProperty({ enum: [...channelActions] })
  @IsIn(channelActions)
  action: (typeof channelActions)[number];

  @ApiPropertyOptional()
  @IsBoolean()
  @IsOptional()
  confirmed?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @Matches(/^[1-9]\d{0,15}$/)
  refundId?: string;

  @ApiPropertyOptional({ format: 'date' })
  @IsOptional()
  @IsDateString({ strict: true })
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  refundDate?: string;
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
  @Matches(/^[1-9]\d{0,15}$/)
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

export class ChannelRefundDto {
  @ApiProperty()
  id: string;

  @ApiProperty({ format: 'date' })
  date: string;

  @ApiProperty()
  amount: number;

  @ApiProperty({ description: 'The provider confirms a return of funds.' })
  paid: boolean;

  @ApiPropertyOptional()
  creditNoteId?: number;

  @ApiPropertyOptional()
  refundPaymentId?: number;
}

export class ChannelRecordDto {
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

  @ApiPropertyOptional({ type: [ChannelRefundDto] })
  refunds?: ChannelRefundDto[];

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
  @ApiProperty()
  configured: boolean;

  @ApiProperty()
  authorizationAvailable: boolean;

  @ApiPropertyOptional({
    description: 'Editable store address for a local development connection.',
  })
  suggestedStoreUrl?: string;

  @ApiPropertyOptional()
  webhooksEnabled?: boolean;

  @ApiProperty({ description: 'Publish Bigcapital quantities to this store.' })
  stockSyncEnabled: boolean;

  @ApiPropertyOptional({
    format: 'date',
    description: 'First order date to import in the organization timezone.',
  })
  transactionStartDate?: string;

  @ApiPropertyOptional()
  ordersChanged?: boolean;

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

  @ApiPropertyOptional()
  canRefund?: boolean;

  @ApiProperty()
  version: number;

  @ApiPropertyOptional()
  lastSyncAt?: string;

  @ApiPropertyOptional({ type: ChannelMappingsDto })
  mappings?: ChannelMappingsDto;

  @ApiProperty({ type: [ChannelRecordDto] })
  records: ChannelRecordDto[];
}
