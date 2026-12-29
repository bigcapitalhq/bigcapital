import {
  type CanActivate,
  type ExecutionContext,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import { MailSendersService } from './MailSenders.service';

@Injectable()
export class MailSenderConfigurationGuard implements CanActivate {
  /**
   * Uses the same configuration check as the preferences response.
   */
  constructor(private readonly senders: MailSendersService) {}

  /**
   * Allows viewing the setup hint even when the provider is disabled.
   */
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
