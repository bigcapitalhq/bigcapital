import { Injectable } from '@nestjs/common';
import { CreateBankRuleService } from './commands/CreateBankRule.service';
import { DeleteBankRuleService } from './commands/DeleteBankRule.service';
import { EditBankRuleService } from './commands/EditBankRule.service';
import { ReorderBankRulesService } from './commands/ReorderBankRules.service';
import { GetBankRuleService } from './queries/GetBankRule.service';
import { GetBankRulesService } from './queries/GetBankRules.service';
import { BankRule } from './models/BankRule';
import { CreateBankRuleDto, EditBankRuleDto } from './dtos/BankRule.dto';

@Injectable()
export class BankRulesApplication {
  constructor(
    private readonly createBankRuleService: CreateBankRuleService,
    private readonly editBankRuleService: EditBankRuleService,
    private readonly deleteBankRuleService: DeleteBankRuleService,
    private readonly getBankRuleService: GetBankRuleService,
    private readonly getBankRulesService: GetBankRulesService,
    private readonly reorderBankRulesService: ReorderBankRulesService,
  ) {}

  /**
   * Creates new bank rule.
   * @param {ICreateBankRuleDTO} createRuleDTO - Bank rule data.
   * @returns {Promise<void>}
   */
  public createBankRule(createRuleDTO: CreateBankRuleDto): Promise<BankRule> {
    return this.createBankRuleService.createBankRule(createRuleDTO);
  }

  /**
   * Edits the given bank rule.
   * @param {number} ruleId - Bank rule identifier.
   * @param {EditBankRuleDto} editRuleDTO - Bank rule data.
   * @returns {Promise<void>}
   */
  public editBankRule(
    ruleId: number,
    editRuleDTO: EditBankRuleDto,
  ): Promise<void> {
    return this.editBankRuleService.editBankRule(ruleId, editRuleDTO);
  }

  public reorderBankRules(ruleIds: number[]): Promise<void> {
    return this.reorderBankRulesService.reorderBankRules(ruleIds);
  }

  /**
   * Deletes the given bank rule.
   * @param {number} ruleId - Bank rule identifier.
   * @returns {Promise<void>}
   */
  public deleteBankRule(ruleId: number): Promise<void> {
    return this.deleteBankRuleService.deleteBankRule(ruleId);
  }

  /**
   * Retrieves the given bank rule.
   * @param {number} ruleId - Bank rule identifier.
   * @returns {Promise<any>}
   */
  public getBankRule(ruleId: number): Promise<any> {
    return this.getBankRuleService.getBankRule(ruleId);
  }

  /**
   * Retrieves the bank rules of the given account.
   * @param {number} accountId - Bank account identifier.
   * @returns {Promise<any>}
   */
  public getBankRules(): Promise<any> {
    return this.getBankRulesService.getBankRules();
  }
}
