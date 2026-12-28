import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsBoolean,
  IsDateString,
  IsString,
  Length,
  Matches,
  ValidateIf,
} from 'class-validator';
import { ChannelVersionDto } from '@/modules/SalesChannels/SalesChannel.dto';

export class WooCommercePreferencesDto extends ChannelVersionDto {
  @ApiProperty()
  @IsBoolean()
  stockSyncEnabled: boolean;

  @ApiPropertyOptional()
  @ValidateIf(
    /** Preserve the store's posting preference when an older client omits it. */
    (_, value) => value !== undefined,
  )
  @IsBoolean()
  autoPostEnabled?: boolean;

  @ApiPropertyOptional()
  @ValidateIf(
    /** Preserve the saved opt-in when an older client omits it. */
    (_, value) => value !== undefined,
  )
  @IsBoolean()
  productTrackingEnabled?: boolean;

  @ApiPropertyOptional()
  @ValidateIf(
    /** Preserve customer tracking when a client omits the setting. */
    (_, value) => value !== undefined,
  )
  @IsBoolean()
  customerTrackingEnabled?: boolean;

  @ApiPropertyOptional({ format: 'date' })
  @ValidateIf(
    /** A stock-only request must preserve the saved start date. */
    (_, value) => value !== undefined,
  )
  @IsDateString({ strict: true })
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  transactionStartDate?: string;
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
