import { ApiProperty } from '@nestjs/swagger';
import { IsBoolean, IsString, Length, Matches } from 'class-validator';
import { ChannelVersionDto } from '@/modules/SalesChannels/SalesChannel.dto';
import { ChannelPreferencesDto } from '../../shared/preferences/ChannelPreferences.dto';

/** Keep the existing WooCommerce schema name for generated clients. */
export class WooCommercePreferencesDto extends ChannelPreferencesDto {}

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
