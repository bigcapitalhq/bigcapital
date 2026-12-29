import { Injectable } from '@nestjs/common';
import type { AddressItem } from '../MailNotification/MailNotification.types';
import type {
  CreateMailSenderDto,
  MailSenderSettingsDto,
} from './MailSenders.dto';
import { MailSenderConfig } from './MailSenderConfig.service';
import { ConnectMailDomainService } from './commands/ConnectMailDomain.service';
import { CreateMailSenderService } from './commands/CreateMailSender.service';
import { DeleteMailSenderService } from './commands/DeleteMailSender.service';
import { DisconnectMailDomainService } from './commands/DisconnectMailDomain.service';
import { EditMailSenderService } from './commands/EditMailSender.service';
import { RefreshMailDomainService } from './commands/RefreshMailDomain.service';
import { ReleaseWorkspaceDomainsService } from './commands/ReleaseWorkspaceDomains.service';
import { SendMailSenderCodeService } from './commands/SendMailSenderCode.service';
import { SetPrimaryMailSenderService } from './commands/SetPrimaryMailSender.service';
import { VerifyMailSenderService } from './commands/VerifyMailSender.service';
import { GetMailSenderSettingsService } from './queries/GetMailSenderSettings.service';
import { GetVerifiedMailSendersService } from './queries/GetVerifiedMailSenders.service';
import { ResolveMailSenderService } from './queries/ResolveMailSender.service';

@Injectable()
export class MailSendersService {
  /**
   * Coordinates sender commands and queries for the active organization.
   */
  constructor(
    private readonly config: MailSenderConfig,
    private readonly settingsService: GetMailSenderSettingsService,
    private readonly createSenderService: CreateMailSenderService,
    private readonly editSenderService: EditMailSenderService,
    private readonly deleteSenderService: DeleteMailSenderService,
    private readonly sendCodeService: SendMailSenderCodeService,
    private readonly verifySenderService: VerifyMailSenderService,
    private readonly setPrimaryService: SetPrimaryMailSenderService,
    private readonly connectDomainService: ConnectMailDomainService,
    private readonly refreshDomainService: RefreshMailDomainService,
    private readonly disconnectDomainService: DisconnectMailDomainService,
    private readonly releaseDomainsService: ReleaseWorkspaceDomainsService,
    private readonly verifiedSendersService: GetVerifiedMailSendersService,
    private readonly resolveSenderService: ResolveMailSenderService,
  ) {}

  /**
   * Indicates whether custom sender delivery is configured.
   */
  get enabled(): boolean {
    return this.config.enabled;
  }

  /**
   * Returns sender preferences and public DNS records.
   */
  getSettings(): Promise<MailSenderSettingsDto> {
    return this.settingsService.getSettings();
  }

  /**
   * Adds a sender and requests mailbox verification.
   */
  create(sender: CreateMailSenderDto): Promise<MailSenderSettingsDto> {
    return this.settingsAfter(this.createSenderService.create(sender));
  }

  /**
   * Updates the sender's display name.
   */
  edit(id: number, name: string): Promise<MailSenderSettingsDto> {
    return this.settingsAfter(this.editSenderService.edit(id, name));
  }

  /**
   * Sends a replacement verification code to the stored address.
   */
  resendCode(id: number): Promise<MailSenderSettingsDto> {
    return this.settingsAfter(this.sendCodeService.send(id));
  }

  /**
   * Confirms mailbox ownership using the supplied code.
   */
  verifySender(id: number, code: string): Promise<MailSenderSettingsDto> {
    return this.settingsAfter(this.verifySenderService.verify(id, code));
  }

  /**
   * Selects the organization's primary sender.
   */
  setPrimary(id: number): Promise<MailSenderSettingsDto> {
    return this.settingsAfter(this.setPrimaryService.setPrimary(id));
  }

  /**
   * Removes a sender and releases its domain when unused.
   */
  remove(id: number): Promise<MailSenderSettingsDto> {
    return this.settingsAfter(this.deleteSenderService.remove(id));
  }

  /**
   * Registers a sending domain with the provider.
   */
  connect(id: number): Promise<MailSenderSettingsDto> {
    return this.settingsAfter(this.connectDomainService.connect(id));
  }

  /**
   * Refreshes DNS status and optionally requests verification.
   */
  refresh(id: number, verify = false): Promise<MailSenderSettingsDto> {
    return this.settingsAfter(this.refreshDomainService.refresh(id, verify));
  }

  /**
   * Releases a domain registration while keeping its verified mailboxes.
   */
  disconnect(id: number): Promise<MailSenderSettingsDto> {
    return this.settingsAfter(this.disconnectDomainService.disconnect(id));
  }

  /**
   * Releases provider registrations before workspace deletion.
   */
  releaseWorkspaceDomains(): Promise<void> {
    return this.releaseDomainsService.releaseWorkspaceDomains();
  }

  /**
   * Lists verified addresses for customer mail composers.
   */
  getVerifiedSenders(): Promise<AddressItem[]> {
    return this.verifiedSendersService.getVerifiedSenders();
  }

  /**
   * Rechecks a queued address before delivery.
   */
  resolveSender(
    email: string,
  ): Promise<{ address: string; name: string } | null> {
    return this.resolveSenderService.resolveSender(email);
  }

  /**
   * Reads the updated preferences only after the command succeeds.
   */
  private async settingsAfter(
    command: Promise<void>,
  ): Promise<MailSenderSettingsDto> {
    await command;
    return this.getSettings();
  }
}
