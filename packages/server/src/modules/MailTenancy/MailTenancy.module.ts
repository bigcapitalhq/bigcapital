import { Module } from '@nestjs/common';
import { MailModule } from '../Mail/Mail.module';
import { MailSendersModule } from '../MailSenders/MailSenders.module';
import { MailTenancy } from './MailTenancy.service';
import { TenancyModule } from '../Tenancy/Tenancy.module';

@Module({
  imports: [TenancyModule, MailModule, MailSendersModule],
  providers: [MailTenancy],
  exports: [MailTenancy],
})
export class MailTenancyModule {}
