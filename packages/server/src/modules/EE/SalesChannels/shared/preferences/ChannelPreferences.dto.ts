import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsDateString, Matches, ValidateIf } from 'class-validator';
import { ChannelVersionDto } from '@/modules/SalesChannels/SalesChannel.dto';

export class ChannelPreferencesDto extends ChannelVersionDto {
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
