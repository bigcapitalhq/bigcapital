import { Inject, Injectable } from '@nestjs/common';
import { GetBankRulesTransformer } from './GetBankRulesTransformer';
import { BankRule } from '../models/BankRule';
import { TransformerInjectable } from '@/modules/Transformer/TransformerInjectable.service';
import { TenantModelProxy } from '@/modules/System/models/TenantBaseModel';

@Injectable()
export class GetBankRulesService {
  constructor(
    private transformer: TransformerInjectable,

    @Inject(BankRule.name)
    private bankRuleModel: TenantModelProxy<typeof BankRule>,
  ) {}

  /**
   * Retrieves the bank rules of the given account.
   * @returns {Promise<any>}
   */
  public async getBankRules(): Promise<any> {
    const bankRule = await this.bankRuleModel()
      .query()
      .modify('inPriorityOrder')
      .withGraphFetched('conditions')
      .withGraphFetched('assignAccount');

    return this.transformer.transform(bankRule, new GetBankRulesTransformer());
  }
}
