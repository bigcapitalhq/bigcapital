import { Body, Controller, HttpCode, Post, UseGuards } from '@nestjs/common';
import {
  ApiConflictResponse,
  ApiOkResponse,
  ApiOperation,
  ApiProperty,
  ApiTags,
} from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsString, Length } from 'class-validator';
import { ApiCommonHeaders } from '@/common/decorators/ApiCommonHeaders';
import { trimText } from '@/utils/trim-text';
import { AuthorizationGuard } from '../Roles/Authorization.guard';
import { PermissionGuard } from '../Roles/Permission.guard';
import { RequirePermission } from '../Roles/RequirePermission.decorator';
import { AbilitySubject } from '../Roles/Roles.types';
import { PreferencesAction } from '../Settings/Settings.types';
import { SkipSubscriptionCheck } from '../Subscription/decorators/SkipSubscriptionCheck.decorator';
import { EnterpriseLicenseService } from './EnterpriseLicense.service';

export class ValidateEnterpriseLicenseDto {
  @ApiProperty({
    description: 'Self-hosted Enterprise license key',
    writeOnly: true,
    minLength: 1,
    maxLength: 256,
  })
  @Transform(trimText)
  @IsString()
  @Length(1, 256)
  licenseKey: string;
}

class ValidateEnterpriseLicenseResponseDto {
  @ApiProperty({
    description: 'Whether the supplied key was accepted for this operation',
  })
  valid: boolean;
}

@Controller('enterprise-license')
@ApiTags('Enterprise License')
@ApiCommonHeaders()
@UseGuards(AuthorizationGuard, PermissionGuard)
export class EnterpriseLicenseController {
  constructor(private readonly license: EnterpriseLicenseService) {}

  /**
   * Activates a valid Enterprise license for all organizations on this server.
   */
  @Post('validate')
  @SkipSubscriptionCheck()
  @HttpCode(200)
  @RequirePermission(PreferencesAction.Mutate, AbilitySubject.Preferences)
  @ApiOperation({
    summary: 'Activate a self-hosted Enterprise license for all organizations',
  })
  @ApiOkResponse({ type: ValidateEnterpriseLicenseResponseDto })
  @ApiConflictResponse({
    description: 'Another license is active or was saved during activation.',
  })
  async validate(
    @Body() body: ValidateEnterpriseLicenseDto,
  ): Promise<ValidateEnterpriseLicenseResponseDto> {
    return { valid: await this.license.validateAndActivate(body.licenseKey) };
  }

  /**
   * Removes the installation credential only after proving possession of the key.
   */
  @Post('revoke')
  @SkipSubscriptionCheck()
  @HttpCode(200)
  @RequirePermission(PreferencesAction.Mutate, AbilitySubject.Preferences)
  @ApiOperation({
    summary: 'Remove Enterprise access from this self-hosted server',
  })
  @ApiOkResponse({ type: ValidateEnterpriseLicenseResponseDto })
  @ApiConflictResponse({
    description: 'The server license changed during revocation.',
  })
  async revoke(
    @Body() body: ValidateEnterpriseLicenseDto,
  ): Promise<ValidateEnterpriseLicenseResponseDto> {
    return { valid: await this.license.revoke(body.licenseKey) };
  }
}
