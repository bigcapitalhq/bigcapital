import { Module } from '@nestjs/common';
import { MailModule } from '../Mail/Mail.module';
import { RegisterTenancyModel } from '../Tenancy/TenancyModels/Tenancy.module';
import { MailSendersController } from './MailSenders.controller';
import { MailSendersService } from './MailSenders.service';
import { MailSenderConfig } from './MailSenderConfig.service';
import { ResendDomains } from './ResendDomains.service';
import { ConnectMailDomainService } from './commands/ConnectMailDomain.service';
import { CreateMailSenderService } from './commands/CreateMailSender.service';
import { DeleteMailSenderService } from './commands/DeleteMailSender.service';
import { DisconnectMailDomainService } from './commands/DisconnectMailDomain.service';
import { EditMailSenderService } from './commands/EditMailSender.service';
import { RefreshMailDomainService } from './commands/RefreshMailDomain.service';
import { ReleaseWorkspaceDomainsService } from './commands/ReleaseWorkspaceDomains.service';
import { SendMailSenderCodeService } from './commands/SendMailSenderCode.service';
import { SetPrimaryMailSenderService } from './commands/SetPrimaryMailSender.service';
import { SyncMailDomainService } from './commands/SyncMailDomain.service';
import { VerifyMailSenderService } from './commands/VerifyMailSender.service';
import { MailDomain } from './models/MailDomain';
import { MailSender } from './models/MailSender';
import { GetMailDomainService } from './queries/GetMailDomain.service';
import { GetMailSenderSettingsService } from './queries/GetMailSenderSettings.service';
import { GetVerifiedMailSendersService } from './queries/GetVerifiedMailSenders.service';
import { ResolveMailSenderService } from './queries/ResolveMailSender.service';

@Module({
  imports: [
    MailModule,
    RegisterTenancyModel(MailDomain),
    RegisterTenancyModel(MailSender),
  ],
  controllers: [MailSendersController],
  providers: [
    MailSendersService,
    MailSenderConfig,
    ResendDomains,
    ConnectMailDomainService,
    CreateMailSenderService,
    DeleteMailSenderService,
    DisconnectMailDomainService,
    EditMailSenderService,
    RefreshMailDomainService,
    ReleaseWorkspaceDomainsService,
    SendMailSenderCodeService,
    SetPrimaryMailSenderService,
    SyncMailDomainService,
    VerifyMailSenderService,
    GetMailDomainService,
    GetMailSenderSettingsService,
    GetVerifiedMailSendersService,
    ResolveMailSenderService,
  ],
  exports: [MailSendersService],
})
export class MailSendersModule {}
