import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Max,
  Min,
} from 'class-validator';
import { ToNumber } from '@/common/decorators/Validators';
import { ATTACHMENT_TARGETS } from '../constants';

export class GetAttachmentsQueryDto {
  @ApiPropertyOptional({ minimum: 1, default: 1 })
  @IsOptional()
  @ToNumber()
  @IsInt()
  @Min(1)
  page?: number;

  @ApiPropertyOptional({ minimum: 1, maximum: 150, default: 20 })
  @IsOptional()
  @ToNumber()
  @IsInt()
  @Min(1)
  @Max(150)
  pageSize?: number;
}

export class AttachmentDocumentDto {
  @ApiProperty()
  id: number;

  @ApiProperty()
  key: string;

  @ApiProperty()
  originName: string;

  @ApiProperty()
  mimeType: string;

  @ApiProperty()
  size: number;

  @ApiProperty()
  createdAt: Date;

  @ApiProperty({
    type: [String],
    description: 'Distinct types of records linked to the document',
  })
  modelRefs: string[];
}

export class AttachmentsListDto {
  @ApiProperty({ type: [AttachmentDocumentDto] })
  documents: AttachmentDocumentDto[];

  @ApiProperty()
  total: number;
}

export class AttachmentTransactionDto {
  @ApiProperty({
    enum: ATTACHMENT_TARGETS.map(
      /** Publish the supported model names for the transaction detail views. */
      ([modelRef]) => modelRef,
    ),
  })
  modelRef: (typeof ATTACHMENT_TARGETS)[number][0];

  @ApiProperty()
  modelId: number;

  @ApiProperty({
    description: 'Transaction number or record ID when unnumbered',
  })
  reference: string;
}

export class AttachmentLinkDto {
  @IsString()
  @IsNotEmpty()
  key: string;
}

export class UnlinkAttachmentDto {
  @IsNotEmpty()
  modelRef: string;

  @IsNotEmpty()
  modelId: number;
}

export class LinkAttachmentDto {
  @IsNotEmpty()
  modelRef: string;

  @IsNotEmpty()
  modelId: number;
}

export class UploadAttachmentDto {
  @ApiProperty({ type: 'string', format: 'binary' })
  file: any;
}
