import { ConflictException, Inject, Injectable } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { raw } from 'objection';
import { events } from '@/common/events/events';
import { TenantModelProxy } from '@/modules/System/models/TenantBaseModel';
import { UnitOfWork } from '@/modules/Tenancy/TenancyDB/UnitOfWork.service';
import { BankRule } from '../models/BankRule';

@Injectable()
export class ReorderBankRulesService {
  constructor(
    private readonly uow: UnitOfWork,
    private readonly eventPublisher: EventEmitter2,

    @Inject(BankRule.name)
    private readonly bankRuleModel: TenantModelProxy<typeof BankRule>,
  ) {}

  public async reorderBankRules(ruleIds: number[]): Promise<void> {
    await this.uow.withTransaction(async (trx) => {
      const bankRules = this.bankRuleModel();
      const rules = await bankRules.query(trx).select('id').forUpdate();
      const storedIds = new Set(rules.map(({ id }) => id));

      if (
        storedIds.size !== ruleIds.length ||
        ruleIds.some((id) => !storedIds.has(id))
      ) {
        throw new ConflictException('The list of bank rules changed.');
      }
      if (ruleIds.length === 0) {
        return;
      }

      const positions = ruleIds.map(() => 'when ? then ?').join(' ');
      const bindings = ruleIds.flatMap((id, index) => [id, index]);

      await bankRules
        .query(trx)
        .whereIn('id', ruleIds)
        .patch({ order: raw(`case ?? ${positions} end`, 'id', ...bindings) });
    });

    if (ruleIds.length > 0) {
      await this.eventPublisher.emitAsync(events.bankRules.onReordered);
    }
  }
}
