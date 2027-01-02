import { inboxPrefixPattern } from '@bigcapital/utils';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { ToNumber } from '@/common/decorators/Validators';
import {
  inboxReasons,
  inboxStatuses,
  type InboxFile,
  type InboxReason,
} from './models/InboxFile';

export class DocumentInboxDto {
  @ApiProperty() available: boolean;
  @ApiProperty() receiving: boolean;
  @ApiProperty() enabled: boolean;
  @ApiPropertyOptional() address?: string;
  @ApiProperty() accountEmail: string;
  @ApiProperty() allowAutomatic: boolean;
  @ApiProperty() automatic: boolean;
  @ApiProperty() pendingCount: number;
  @ApiProperty() processingCount: number;
  @ApiPropertyOptional() latestDocumentId?: number;
  @ApiPropertyOptional() latestMessageId?: number;
}

export class UpdateInboxAddressDto {
  static readonly redactValidationValues = true;
  static readonly forbidNonWhitelisted = true;

  @ApiProperty({ example: 'invoices', minLength: 1, maxLength: 31 })
  @IsString()
  @MaxLength(31)
  @Matches(inboxPrefixPattern)
  prefix: string;
}

const actions = ['rotate', 'disable', 'enable', 'manual'] as const;
export class InboxSettingsDto {
  @ApiProperty({ enum: [...actions] })
  @IsIn(actions)
  action: (typeof actions)[number];
}

export class VerifyInboxDto {
  static readonly redactValidationValues = true;
  @ApiProperty({ example: '123456' })
  @IsString()
  @Matches(/^\d{6}$/)
  code: string;
}

export class ReceivedFileDto {
  @ApiProperty() id: number;
  @ApiProperty() fileName: string;
  @ApiProperty() mimeType: string;
  @ApiPropertyOptional() size?: number;
  @ApiProperty({ enum: [...inboxStatuses] }) status: InboxFile['status'];
  @ApiPropertyOptional({ enum: [...inboxReasons] }) reason?: InboxReason;
  @ApiProperty() automatic: boolean;
  @ApiPropertyOptional({
    description: 'Shared document key, available only after filing.',
  })
  documentKey?: string;
}

export class ReceivedMessageDto {
  @ApiProperty() id: number;
  @ApiProperty() sender: string;
  @ApiProperty() subject: string;
  @ApiProperty() receivedAt: Date;
  @ApiProperty() expiresAt: Date;
  @ApiProperty() omittedCount: number;
  @ApiProperty({ type: [ReceivedFileDto] }) files: ReceivedFileDto[];
}

export class ReceivedMessagesQueryDto {
  @ApiPropertyOptional({ minimum: 1, default: 1 })
  @IsOptional()
  @ToNumber()
  @IsInt()
  @Min(1)
  @Max(100000)
  page?: number;

  @ApiPropertyOptional({ enum: ['all', 'pending'] })
  @IsOptional()
  @IsIn(['all', 'pending'])
  view?: 'all' | 'pending';
}

export class ReceivedMessagesDto {
  @ApiProperty({ type: [ReceivedMessageDto] }) messages: ReceivedMessageDto[];
  @ApiProperty() total: number;
  @ApiProperty() pageSize: number;
}

export class InboxSelectionDto {
  @ApiProperty({ type: [Number], minItems: 1, maxItems: 50 })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(50)
  @ArrayUnique()
  @IsInt({ each: true })
  @Min(1, { each: true })
  @Max(4294967295, { each: true })
  fileIds: number[];
}

export class InboxActionResultDto {
  @ApiProperty() fileId: number;
  @ApiProperty() success: boolean;
  @ApiPropertyOptional() documentId?: number;
}
