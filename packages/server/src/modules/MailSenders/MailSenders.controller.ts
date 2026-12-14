import {
  Body,
  type CanActivate,
  Controller,
  Delete,
  type ExecutionContext,
  Get,
  HttpCode,
  Injectable,
  Param,
  ParseIntPipe,
  Post,
  Put,
  ServiceUnavailableException,
  UseGuards,
} from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AuthThrottle } from '../App/AppThrottle.throttlers';
import { AuthorizationGuard } from '../Roles/Authorization.guard';
import { PermissionGuard } from '../Roles/Permission.guard';
import { RequirePermission } from '../Roles/RequirePermission.decorator';
import { AbilitySubject } from '../Roles/Roles.types';
import { PreferencesAction } from '../Settings/Settings.types';
import {
  CreateMailSenderDto,
  EditMailSenderDto,
  MailSenderSettingsDto,
  VerifyMailSenderDto,
} from './MailSenders.dto';
import { MailSendersService } from './MailSenders.service';

@Injectable()
class MailSenderConfigurationGuard implements CanActivate {
  /** Uses the same configuration check as the preferences response. */
  constructor(private readonly senders: MailSendersService) {}

  /** Allow viewing the setup hint even when the provider is disabled. */
  canActivate(context: ExecutionContext): boolean {
    if (
      !this.senders.enabled &&
      context.switchToHttp().getRequest().method !== 'GET'
    ) {
      throw new ServiceUnavailableException(
        'Configure Resend and the platform sender before managing custom addresses.',
      );
    }
    return true;
  }
}

@ApiTags('Mail senders')
@Controller('mail-senders')
@UseGuards(AuthorizationGuard, PermissionGuard, MailSenderConfigurationGuard)
@RequirePermission(PreferencesAction.Mutate, AbilitySubject.Preferences)
export class MailSendersController {
  /** Routes sender management to the active organization. */
  constructor(private readonly senders: MailSendersService) {}

  /** Returns the current organization's sender preferences and DNS instructions. */
  @Get()
  @ApiOkResponse({ type: MailSenderSettingsDto })
  @ApiOperation({ summary: 'Get organization mail senders and domains' })
  getSettings() {
    return this.senders.getSettings();
  }

  /** Adds an address and requests proof of mailbox ownership. */
  @Post()
  @HttpCode(200)
  @AuthThrottle()
  @ApiOkResponse({ type: MailSenderSettingsDto })
  @ApiOperation({ summary: 'Add an email sender and send a verification code' })
  create(@Body() body: CreateMailSenderDto) {
    return this.senders.create(body);
  }

  /** Changes the display name without transferring verification to another address. */
  @Put(':id')
  @ApiOkResponse({ type: MailSenderSettingsDto })
  @ApiOperation({ summary: 'Rename an email sender' })
  edit(@Param('id', ParseIntPipe) id: number, @Body() body: EditMailSenderDto) {
    return this.senders.edit(id, body.name);
  }

  /** Removes a sender and releases its domain when no other senders use it. */
  @Delete(':id')
  @ApiOkResponse({ type: MailSenderSettingsDto })
  @ApiOperation({ summary: 'Remove an email sender' })
  remove(@Param('id', ParseIntPipe) id: number) {
    return this.senders.remove(id);
  }

  /** Confirms a time-limited code for one address. */
  @Post(':id/verify')
  @HttpCode(200)
  @AuthThrottle()
  @ApiOkResponse({ type: MailSenderSettingsDto })
  @ApiOperation({ summary: 'Verify a sender email address' })
  verifySender(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: VerifyMailSenderDto,
  ) {
    return this.senders.verifySender(id, body.code);
  }

  /** Replaces the previous verification code. */
  @Post(':id/resend')
  @HttpCode(200)
  @AuthThrottle()
  @ApiOkResponse({ type: MailSenderSettingsDto })
  @ApiOperation({ summary: 'Resend a mailbox verification code' })
  resend(@Param('id', ParseIntPipe) id: number) {
    return this.senders.resendCode(id);
  }

  /** Chooses the default address for customer-facing mail. */
  @Post(':id/primary')
  @HttpCode(200)
  @ApiOkResponse({ type: MailSenderSettingsDto })
  @ApiOperation({ summary: 'Set the primary email sender' })
  setPrimary(@Param('id', ParseIntPipe) id: number) {
    return this.senders.setPrimary(id);
  }

  /** Creates a sending domain using the name derived from the sender. */
  @Post('domains/:id/connect')
  @HttpCode(200)
  @AuthThrottle()
  @ApiOkResponse({ type: MailSenderSettingsDto })
  @ApiOperation({ summary: 'Connect a domain and retrieve its DNS records' })
  connect(@Param('id', ParseIntPipe) id: number) {
    return this.senders.connect(id);
  }

  /** Starts an asynchronous DNS check and returns the current provider state. */
  @Post('domains/:id/verify')
  @HttpCode(200)
  @ApiOkResponse({ type: MailSenderSettingsDto })
  @ApiOperation({ summary: 'Request domain verification' })
  verifyDomain(@Param('id', ParseIntPipe) id: number) {
    return this.senders.refresh(id, true);
  }

  /** Retrieves the latest DNS results without starting a new verification. */
  @Post('domains/:id/refresh')
  @HttpCode(200)
  @ApiOkResponse({ type: MailSenderSettingsDto })
  @ApiOperation({ summary: 'Refresh domain verification status' })
  refresh(@Param('id', ParseIntPipe) id: number) {
    return this.senders.refresh(id);
  }

  /** Disables custom delivery and releases the provider domain. */
  @Delete('domains/:id')
  @ApiOkResponse({ type: MailSenderSettingsDto })
  @ApiOperation({ summary: 'Disconnect a sending domain' })
  disconnect(@Param('id', ParseIntPipe) id: number) {
    return this.senders.disconnect(id);
  }
}
