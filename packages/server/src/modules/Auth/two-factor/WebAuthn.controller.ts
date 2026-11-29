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
import { WebAuthnService } from './WebAuthn.service';
import {
  WebAuthnCredentialResponseDto,
  WebAuthnDeleteDto,
  WebAuthnListResponseDto,
  WebAuthnOptionsResponseDto,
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
)
@TenantAgnosticRoute()
@AllowWithoutTwoFactor()
@UseGuards(RejectApiKeyGuard)
@Throttle({ auth: {} })
export class WebAuthnController {
  constructor(
    private readonly webAuthnService: WebAuthnService,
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
    const credentials = await this.webAuthnService.listCredentials(this.userId);
    return { credentials };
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
}
