import { compare } from 'bcrypt';
import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import type { TenantModelProxy } from '@/modules/System/models/TenantBaseModel';
import { CODE_VALID_MS, MAX_ATTEMPTS } from '../constants';
import { MailSender } from '../models/MailSender';
import { getPendingMailSender } from '../queries/getPendingMailSender';

@Injectable()
export class VerifyMailSenderService {
  /**
   * Uses the active organization's database to verify mailbox ownership.
   */
  constructor(
    @Inject(MailSender.name)
    private readonly mailSenderModel: TenantModelProxy<typeof MailSender>,
  ) {}

  /**
   * Counts attempts before comparison and only consumes the same unexpired code once.
   */
  async verify(id: number, code: string): Promise<void> {
    const senderModel = this.mailSenderModel();
    const { codeHash } = await getPendingMailSender(senderModel, id);
    const invalid = new BadRequestException(
      'Invalid or expired verification code. Request a new code if needed.',
    );
    if (!codeHash) throw invalid;

    /**
     * Restricts changes to the same pending challenge, even during a concurrent resend.
     */
    const challenge = () =>
      senderModel
        .query()
        .where({ id })
        .modify(
          'activeChallenge',
          codeHash,
          new Date(Date.now() - CODE_VALID_MS),
        );

    const counted = await challenge()
      .where('codeAttempts', '<', MAX_ATTEMPTS)
      .increment('codeAttempts', 1);
    if (!counted || !(await compare(code, codeHash))) throw invalid;
    const verified = await challenge().patch({
      verified: true,
      codeHash: null,
      codeSentAt: null,
      codeAttempts: 0,
    });
    if (!verified) throw invalid;
  }
}
