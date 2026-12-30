import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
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
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import { PaginatedResponseDto } from '@/common/dtos/PaginatedResults.dto';
import { channelExternalId, channelGatewayId } from './ChannelIdentifiers';

export class ChannelTargetDto {
  @ApiPropertyOptional({
    description: 'Required when more than one store exists.',
  })
  @ValidateIf(
    /** Only omission can invoke single-store compatibility. */
    (_, value) => value !== undefined,
  )
  @IsInt()
  @Min(1)
  channelId?: number;
}

export class ChannelQueryDto extends ChannelTargetDto {
  @Type(
    /** Convert the query string before validating the numeric ID. */
    () => Number,
  )
  declare channelId?: number;
}

const recordStatuses = [
  'ready',
  'waiting',
  'review',
  'posted',
  'excluded',
] as const;
const recordColumns = [
  'number',
  'date',
  'method',
  'total',
  'refundTotal',
  'status',
] as const;

export class ChannelRecordsQueryDto extends ChannelQueryDto {
  @ApiPropertyOptional({ type: Number, minimum: 1, default: 1 })
  @Type(
    /** Parse the one-based page number from the query string. */
    () => Number,
  )
  @IsInt()
  @Min(1)
  @Max(Number.MAX_SAFE_INTEGER)
  page = 1;

  @ApiPropertyOptional({ type: Number, minimum: 1, maximum: 100, default: 25 })
  @Type(
    /** Parse the requested number of orders per page. */
    () => Number,
  )
  @IsInt()
  @Min(1)
  @Max(100)
  pageSize = 25;

  @ApiPropertyOptional({ enum: ['all', ...recordStatuses] })
  @IsOptional()
  @IsIn(['all', ...recordStatuses])
  status?: 'all' | (typeof recordStatuses)[number];

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(255)
  search?: string;

  @ApiPropertyOptional({ enum: [...recordColumns] })
  @IsOptional()
  @IsIn(recordColumns)
  sortBy?: (typeof recordColumns)[number];

  @ApiPropertyOptional({ enum: ['asc', 'desc'] })
  @IsOptional()
  @IsIn(['asc', 'desc'])
  sortOrder?: 'asc' | 'desc';

  @ApiPropertyOptional({
    description: 'Limit bulk selection to unposted orders.',
  })
  @IsOptional()
  @Transform(
    /** Preserve invalid values for validation instead of treating every string as true. */
    ({ value }) =>
      value === 'true' ? true : value === 'false' ? false : value,
  )
  @IsBoolean()
  selectableOnly?: boolean;
}

export class ChannelVersionDto extends ChannelTargetDto {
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

export class ChannelPreviewDto extends ChannelTargetDto {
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
  'undo',
  ...exclusionActions,
  'syncRefunds',
  'confirmRefund',
] as const;

class ChannelRevisionDto {
  @ApiProperty()
  @Matches(/^[a-f0-9]{64}$/)
  revision: string;
}

class ChannelSelectionDto extends ChannelRevisionDto {
  @ApiProperty()
  @IsInt()
  @Min(1)
  id: number;
}

export class ChannelBulkActionDto extends ChannelTargetDto {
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

export class ChannelActionDto extends ChannelTargetDto {
  @ApiProperty()
  @Matches(/^[a-f0-9]{64}$/)
  revision: string;

  @ApiProperty({ enum: [...channelActions] })
  @IsIn(channelActions)
  action: (typeof channelActions)[number];

  @ApiPropertyOptional()
  @IsBoolean()
  @IsOptional()
  confirmed?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @Matches(channelExternalId)
  refundId?: string;

  @ApiPropertyOptional({ format: 'date' })
  @IsOptional()
  @IsDateString({ strict: true })
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  refundDate?: string;
}

class ChannelGatewayDto {
  @ApiProperty()
  @Matches(channelGatewayId)
  method: string;

  @ApiProperty()
  @IsInt()
  @Min(1)
  clearingAccountId: number;
}

class ChannelTaxDto {
  @ApiProperty()
  @Matches(channelExternalId)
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

  @ApiPropertyOptional({
    description:
      'Customer matched for this order instead of the shared mapping.',
  })
  customerId?: number;

  @ApiProperty()
  orderId: string;

  @ApiProperty()
  number: string;

  @ApiProperty()
  sourceStatus: string;

  @ApiProperty({ enum: [...recordStatuses] })
  status: (typeof recordStatuses)[number];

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

  @ApiPropertyOptional({
    description: 'The operator may undo this posting after confirmation.',
  })
  canUndo?: boolean;

  @ApiPropertyOptional({
    description: 'A known reason this posting cannot be undone.',
  })
  undoBlockedReason?: string;
}

export class SalesChannelSummaryDto {
  @ApiProperty()
  id: number;

  @ApiProperty()
  name: string;

  @ApiProperty()
  storeUrl: string;

  @ApiProperty({ enum: ['disconnected', 'connected', 'paused'] })
  status: 'disconnected' | 'connected' | 'paused';

  @ApiProperty()
  version: number;

  @ApiPropertyOptional()
  lastSyncAt?: string;
}

export class ChannelSettingsDto {
  @ApiProperty()
  configured: boolean;

  @ApiProperty()
  authorizationAvailable: boolean;

  @ApiPropertyOptional({
    description: 'Editable store address for a local development connection.',
  })
  suggestedStoreUrl?: string;
}

export class SalesChannelConnectionsDto extends ChannelSettingsDto {
  @ApiProperty({ type: [SalesChannelSummaryDto] })
  connections: SalesChannelSummaryDto[];
}

export class SalesChannelDto extends ChannelSettingsDto {
  @ApiPropertyOptional({
    description: 'Permanent connection ID, absent before setup.',
  })
  id?: number;

  @ApiPropertyOptional()
  webhooksEnabled?: boolean;

  @ApiProperty({ description: 'Publish Bigcapital quantities to this store.' })
  stockSyncEnabled: boolean;

  @ApiProperty({
    description: 'Automatically post ready orders as invoices and payments.',
  })
  autoPostEnabled: boolean;

  @ApiProperty({ description: 'Save store products as Bigcapital items.' })
  productTrackingEnabled: boolean;

  @ApiProperty({ description: 'Save store customers in Bigcapital.' })
  customerTrackingEnabled: boolean;

  @ApiPropertyOptional({
    format: 'date',
    description: 'First order date to import in the organization timezone.',
  })
  transactionStartDate?: string;

  @ApiPropertyOptional()
  ordersChanged?: boolean;

  @ApiProperty({ enum: ['disconnected', 'connected', 'paused'] })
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
}

export class SalesChannelRecordsDto extends PaginatedResponseDto<ChannelRecordDto> {
  @ApiProperty({ type: [ChannelRecordDto] })
  declare data: ChannelRecordDto[];
}

export class ChannelMappingOptionsDto {
  @ApiProperty({ type: [String] })
  methods: string[];

  @ApiProperty({ type: [String] })
  rateIds: string[];
}
