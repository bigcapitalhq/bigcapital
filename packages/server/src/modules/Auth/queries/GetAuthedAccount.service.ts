import { Injectable } from '@nestjs/common';
import { TenancyContext } from '@/modules/Tenancy/TenancyContext.service';
import { GetAuthedAccountTransformer } from './GetAuthedAccount.transformer';

@Injectable()
export class GetAuthenticatedAccount {
  constructor(private readonly tenancyContext: TenancyContext) {}

  /** Returns the signed-in user's status without requiring a selected workspace. */
  async getAccount() {
    const account = await this.tenancyContext.getSystemUser();

    return new GetAuthedAccountTransformer().work(account);
  }
}
