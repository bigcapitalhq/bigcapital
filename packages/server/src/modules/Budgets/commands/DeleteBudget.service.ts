import { Inject, Injectable } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { Knex } from 'knex';
import { UnitOfWork } from '@/modules/Tenancy/TenancyDB/UnitOfWork.service';
import { events } from '@/common/events/events';
import { TenantModelProxy } from '@/modules/System/models/TenantBaseModel';
import { Budget } from '../models/Budget';
import { BudgetEntry } from '../models/BudgetEntry';
import {
  IBudgetDeletedPayload,
  IBudgetDeletingPayload,
} from '../types/Budgets.types';

@Injectable()
export class DeleteBudgetService {
  constructor(
    private readonly eventPublisher: EventEmitter2,
    private readonly uow: UnitOfWork,

    @Inject(Budget.name)
    private readonly budgetModel: TenantModelProxy<typeof Budget>,

    @Inject(BudgetEntry.name)
    private readonly budgetEntryModel: TenantModelProxy<typeof BudgetEntry>,
  ) {}

  /**
   * Deletes the given budget.
   * @param {number} budgetId - Budget id.
   * @returns {Promise<{ oldBudget: Budget }>}
   */
  public deleteBudget = async (
    budgetId: number,
  ): Promise<{ oldBudget: Budget }> => {
    return this.uow.withTransaction(async (trx) => {
      const oldBudget = await this.budgetModel()
        .query(trx)
        .findById(budgetId)
        .forUpdate()
        .throwIfNotFound();

      await this.deleteBudgetWithEntries(oldBudget, trx);
      return { oldBudget };
    });
  };

  public bulkDeleteBudgets = async (budgetIds: number[]): Promise<void> => {
    await this.uow.withTransaction(async (trx) => {
      const budgets = await this.budgetModel()
        .query(trx)
        .findByIds(budgetIds)
        .orderBy('id')
        .forUpdate();

      for (const budget of budgets) {
        await this.deleteBudgetWithEntries(budget, trx);
      }
    });
  };

  private async deleteBudgetWithEntries(
    oldBudget: Budget,
    trx: Knex.Transaction,
  ) {
    const budgetId = oldBudget.id;

    await this.eventPublisher.emitAsync(events.budgets.onDeleting, {
      oldBudget,
      trx,
    } satisfies IBudgetDeletingPayload);

    await this.budgetEntryModel()
      .query(trx)
      .where('budgetId', budgetId)
      .delete();
    await this.budgetModel().query(trx).findById(budgetId).delete();

    await this.eventPublisher.emitAsync(events.budgets.onDeleted, {
      budgetId,
      oldBudget,
      trx,
    } satisfies IBudgetDeletedPayload);
  }
}
