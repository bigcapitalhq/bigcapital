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
import { Throttle } from '@nestjs/throttler';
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
import { RejectApiKeyGuard } from './RejectApiKey.guard';
import { AllowWithoutTwoFactor } from './TwoFactor.constants';
import { TwoFactorService } from './TwoFactor.service';
import { WebAuthnService } from './WebAuthn.service';
import { TwoFactorRecoveryCodesResponseDto } from './dtos/TwoFactor.dto';
import {
  WebAuthnCredentialResponseDto,
  WebAuthnDeleteDto,
  WebAuthnListResponseDto,
  WebAuthnOptionsResponseDto,
  WebAuthnRecoveryCodesConfirmDto,
  WebAuthnRegisterConfirmDto,
  WebAuthnRegisterConfirmResponseDto,
  WebAuthnRenameDto,
} from './dtos/WebAuthn.dto';

/**
 * Security keys and passkeys (WebAuthn) management for the signed-in user.
 */
@Controller('/auth/two-factor/webauthn')
@ApiTags('Auth')
@ApiExtraModels(
  WebAuthnCredentialResponseDto,
  WebAuthnListResponseDto,
  WebAuthnOptionsResponseDto,
  WebAuthnRegisterConfirmResponseDto,
  TwoFactorRecoveryCodesResponseDto,
)
@TenantAgnosticRoute()
@AllowWithoutTwoFactor()
@UseGuards(RejectApiKeyGuard)
@Throttle({ auth: {} })
export class WebAuthnController {
  constructor(
    private readonly webAuthnService: WebAuthnService,
    private readonly twoFactorService: TwoFactorService,
    private readonly clsService: ClsService,
  ) {}

  private get userId(): number {
    return this.clsService.get<number>('userId');
  }

  private get organizationId(): string | undefined {
    return this.clsService.get<string>('organizationId');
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
    const [credentials, recoveryCodesRemaining] = await Promise.all([
      this.webAuthnService.listCredentials(this.userId),
      this.twoFactorService.getRecoveryCodesRemaining(this.userId),
    ]);
    return { credentials, recoveryCodesRemaining };
  }

  @Post('/register/start')
  @HttpCode(200)
  @ApiOperation({
    summary:
      'Start registering a security key or passkey: returns WebAuthn creation options',
  })
  @ApiResponse({
    status: 200,
    schema: { $ref: getSchemaPath(WebAuthnOptionsResponseDto) },
  })
  startRegister(): Promise<WebAuthnOptionsResponseDto> {
    return this.webAuthnService.startRegistration(this.userId);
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

  @Post('/:id/delete')
  @HttpCode(204)
  @ApiOperation({
    summary:
      'Remove a registered security key or passkey (password confirmation required)',
  })
  @ApiParam({ name: 'id', type: Number })
  @ApiBody({ type: WebAuthnDeleteDto })
  @ApiResponse({ status: 204, description: 'Credential removed.' })
  async remove(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: WebAuthnDeleteDto,
  ): Promise<void> {
    await this.webAuthnService.deleteCredential(
      this.userId,
      id,
      body.password,
      this.organizationId,
    );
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
