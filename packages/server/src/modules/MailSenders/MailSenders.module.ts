import { Module } from '@nestjs/common';
import { MailModule } from '../Mail/Mail.module';
import { MailSendersController } from './MailSenders.controller';
import { MailSendersService } from './MailSenders.service';
import { ResendDomains } from './ResendDomains.service';
import { SenderVerification } from './SenderVerification.service';

@Module({
  imports: [MailModule],
  controllers: [MailSendersController],
  providers: [MailSendersService, ResendDomains, SenderVerification],
  exports: [MailSendersService],
})
export class MailSendersModule {}
