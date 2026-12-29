import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBody,
  ApiExtraModels,
  ApiOperation,
  ApiParam,
  ApiResponse,
  ApiTags,
  getSchemaPath,
} from '@nestjs/swagger';
import { ClsService } from 'nestjs-cls';
import { TenantAgnosticRoute } from '@/modules/Tenancy/TenancyGlobal.guard';
import { AuthThrottle } from '../../App/AppThrottle.throttlers';
import { RejectApiKeyGuard } from './RejectApiKey.guard';
import { AllowWithoutTwoFactor } from './TwoFactor.constants';
import { TwoFactorService } from './TwoFactor.service';
import { WebAuthnService } from './WebAuthn.service';
import { TwoFactorRecoveryCodesResponseDto } from './dtos/TwoFactor.dto';
import {
  WebAuthnCredentialResponseDto,
  WebAuthnDeleteDto,
  WebAuthnGoogleReauthStartResponseDto,
  WebAuthnListResponseDto,
  WebAuthnOptionsResponseDto,
  WebAuthnRecoveryCodesConfirmDto,
  WebAuthnRegisterConfirmDto,
  WebAuthnRegisterConfirmResponseDto,
  WebAuthnRegisterStartDto,
  WebAuthnRenameDto,
} from './dtos/WebAuthn.dto';

/**
 * Security keys and passkeys (WebAuthn) management for the signed-in user.
 */
@Controller('/auth/two-factor/webauthn')
@ApiTags('Auth')
@ApiExtraModels(
  WebAuthnCredentialResponseDto,
  WebAuthnGoogleReauthStartResponseDto,
  WebAuthnListResponseDto,
  WebAuthnOptionsResponseDto,
  WebAuthnRegisterConfirmResponseDto,
  TwoFactorRecoveryCodesResponseDto,
)
@TenantAgnosticRoute()
@AllowWithoutTwoFactor()
@UseGuards(RejectApiKeyGuard)
@AuthThrottle()
export class WebAuthnController {
  constructor(
    private readonly webAuthnService: WebAuthnService,
    private readonly twoFactorService: TwoFactorService,
    private readonly clsService: ClsService,
  ) {}

  private get userId(): number {
    return this.clsService.get<number>('userId');
  }

  @Get()
  @ApiOperation({
    summary:
      'List registered security keys and passkeys for the signed-in user',
  })
  @ApiResponse({
    status: 200,
    schema: { $ref: getSchemaPath(WebAuthnListResponseDto) },
  })
  async list(): Promise<WebAuthnListResponseDto> {
    const [
      credentials,
      recoveryCodesRemaining,
      hasPassword,
      totpEnabled,
      googleReauthAvailable,
    ] = await Promise.all([
      this.webAuthnService.listCredentials(this.userId),
      this.twoFactorService.getRecoveryCodesRemaining(this.userId),
      this.webAuthnService.userHasPassword(this.userId),
      this.twoFactorService.isEnabled(this.userId),
      this.webAuthnService.canUseGoogleReauth(this.userId),
    ]);
    return {
      credentials,
      recoveryCodesRemaining,
      hasPassword,
      totpEnabled,
      googleReauthAvailable,
    };
  }

  @Post('/reauth/google/start')
  @HttpCode(200)
  @ApiOperation({
    summary:
      'Start fresh account-bound Google reauthentication before registering a first passkey on a Google-only account',
  })
  @ApiResponse({
    status: 200,
    schema: { $ref: getSchemaPath(WebAuthnGoogleReauthStartResponseDto) },
  })
  startGoogleReauth(): Promise<WebAuthnGoogleReauthStartResponseDto> {
    return this.webAuthnService.startGoogleReauth(this.userId);
  }

  @Post('/register/reauth/start')
  @HttpCode(200)
  @ApiOperation({
    summary:
      'Start WebAuthn reauthentication with an existing key before registering another credential',
  })
  @ApiResponse({
    status: 200,
    schema: { $ref: getSchemaPath(WebAuthnOptionsResponseDto) },
  })
  startRegisterReauth(): Promise<WebAuthnOptionsResponseDto> {
    return this.webAuthnService.startRegisterReauth(this.userId);
  }

  @Post('/register/start')
  @HttpCode(200)
  @ApiOperation({
    summary:
      'Start registering a security key or passkey: verifies reauthentication and returns WebAuthn creation options',
  })
  @ApiBody({ type: WebAuthnRegisterStartDto, required: false })
  @ApiResponse({
    status: 200,
    schema: { $ref: getSchemaPath(WebAuthnOptionsResponseDto) },
  })
  startRegister(
    @Body() body: WebAuthnRegisterStartDto,
  ): Promise<WebAuthnOptionsResponseDto> {
    return this.webAuthnService.startRegistration(this.userId, {
      purpose: 'register',
      reauth: body,
    });
  }

  @Post('/register/confirm')
  @HttpCode(200)
  @ApiOperation({
    summary:
      'Verify and save a new security key or passkey (returns recovery codes on first MFA enrollment)',
  })
  @ApiBody({ type: WebAuthnRegisterConfirmDto })
  @ApiResponse({
    status: 200,
    schema: { $ref: getSchemaPath(WebAuthnRegisterConfirmResponseDto) },
  })
  confirmRegister(
    @Body() body: WebAuthnRegisterConfirmDto,
  ): Promise<WebAuthnRegisterConfirmResponseDto> {
    return this.webAuthnService.confirmRegistration(
      this.userId,
      body.challengeToken,
      body.credentialJson,
      body.name,
    );
  }

  @Patch('/:id')
  @HttpCode(200)
  @ApiOperation({ summary: 'Rename a registered security key or passkey' })
  @ApiParam({ name: 'id', type: Number })
  @ApiBody({ type: WebAuthnRenameDto })
  @ApiResponse({
    status: 200,
    schema: { $ref: getSchemaPath(WebAuthnCredentialResponseDto) },
  })
  rename(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: WebAuthnRenameDto,
  ): Promise<WebAuthnCredentialResponseDto> {
    return this.webAuthnService.renameCredential(this.userId, id, body.name);
  }

  @Post('/:id/delete/start')
  @HttpCode(200)
  @ApiOperation({
    summary:
      'Start WebAuthn second-factor verification for removing a credential',
  })
  @ApiParam({ name: 'id', type: Number })
  @ApiResponse({
    status: 200,
    schema: { $ref: getSchemaPath(WebAuthnOptionsResponseDto) },
  })
  startRemove(
    @Param('id', ParseIntPipe) id: number,
  ): Promise<WebAuthnOptionsResponseDto> {
    return this.webAuthnService.startCredentialDelete(this.userId, id);
  }

  @Post('/:id/delete')
  @HttpCode(204)
  @ApiOperation({
    summary:
      'Remove a registered security key or passkey (password when set plus an enrolled second factor or recovery code required)',
  })
  @ApiParam({ name: 'id', type: Number })
  @ApiBody({ type: WebAuthnDeleteDto })
  @ApiResponse({ status: 204, description: 'Credential removed.' })
  async remove(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: WebAuthnDeleteDto,
  ): Promise<void> {
    await this.webAuthnService.deleteCredential(this.userId, id, {
      password: body.password,
      challengeToken: body.challengeToken,
      credentialJson: body.credentialJson,
      code: body.code,
      recoveryCode: body.recoveryCode,
    });
  }

  @Post('/recovery-codes/start')
  @HttpCode(200)
  @ApiOperation({
    summary:
      'Start rotating shared recovery codes verified by a registered security key or passkey',
  })
  @ApiResponse({
    status: 200,
    schema: { $ref: getSchemaPath(WebAuthnOptionsResponseDto) },
  })
  startRecoveryCodes(): Promise<WebAuthnOptionsResponseDto> {
    return this.webAuthnService.startRecoveryCodeRotation(this.userId);
  }

  @Post('/recovery-codes/confirm')
  @HttpCode(200)
  @ApiOperation({
    summary:
      'Confirm recovery-code rotation with password (when set) and WebAuthn assertion',
  })
  @ApiBody({ type: WebAuthnRecoveryCodesConfirmDto })
  @ApiResponse({
    status: 200,
    schema: { $ref: getSchemaPath(TwoFactorRecoveryCodesResponseDto) },
  })
  async confirmRecoveryCodes(
    @Body() body: WebAuthnRecoveryCodesConfirmDto,
  ): Promise<TwoFactorRecoveryCodesResponseDto> {
    const recoveryCodes =
      await this.webAuthnService.confirmRecoveryCodeRotation(
        this.userId,
        body.password,
        body.challengeToken,
        body.credentialJson,
      );
    return { recoveryCodes };
  }
}
