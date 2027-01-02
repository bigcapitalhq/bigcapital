import { ApiProperty, PartialType, OmitType } from '@nestjs/swagger';
import { IsIn, IsObject, IsString, Matches, MaxLength } from 'class-validator';
import { reportActions } from './configuration';

export class CreateCustomReportDto {
  @ApiProperty()
  @IsString()
  @Matches(/\S/)
  @MaxLength(255)
  name: string;

  @ApiProperty()
  @IsString()
  @MaxLength(2000)
  description: string;

  @ApiProperty({ enum: ['private', 'organization'] })
  @IsIn(['private', 'organization'])
  visibility: 'private' | 'organization';

  @ApiProperty({ enum: Object.keys(reportActions) })
  @IsIn(Object.keys(reportActions))
  reportType: string;

  @ApiProperty({ type: Object, additionalProperties: true })
  @IsObject()
  configuration: Record<string, unknown>;
}

export class UpdateCustomReportDto extends PartialType(
  OmitType(CreateCustomReportDto, ['reportType'] as const),
  { skipNullProperties: false },
) {}

export class CustomReportDto extends CreateCustomReportDto {
  @ApiProperty()
  id: number;
  @ApiProperty()
  configurationVersion: number;
  @ApiProperty()
  createdBy: number;
  @ApiProperty()
  ownerName: string;
  @ApiProperty()
  canEdit: boolean;
  @ApiProperty()
  updatedAt: Date;
  @ApiProperty({ required: false })
  hasMissingFilters?: boolean;
  @ApiProperty()
  isOwner: boolean;
}
