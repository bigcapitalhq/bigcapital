import { Knex } from 'knex';
import { castArray, uniq } from 'lodash';
import { DeleteBankRuleService } from './DeleteBankRule.service';
import { Injectable } from '@nestjs/common';

@Injectable()
export class DeleteBankRulesService {
  constructor(private readonly deleteBankRuleService: DeleteBankRuleService) {}

  /**
   * Deletes rules in order and propagates failures to the caller's transaction.
   * @param {number | Array<number>} bankRuleId - The bank rule id or ids.
   * @param {Knex.Transaction} trx - The transaction.
   */
  async deleteBankRules(
    bankRuleId: number | Array<number>,
    trx?: Knex.Transaction,
  ) {
    const bankRulesIds = uniq(castArray(bankRuleId));

    for (const ruleId of bankRulesIds) {
      await this.deleteBankRuleService.deleteBankRule(ruleId, trx);
    }
  }
}
