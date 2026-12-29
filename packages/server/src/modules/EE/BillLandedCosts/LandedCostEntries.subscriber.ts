import { Injectable } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { events } from '@/common/events/events';
import { Features } from '@/common/types/Features';
import type {
  IBillCreatingPayload,
  IBillEditingPayload,
} from '@/modules/Bills/Bills.types';
import type {
  IExpenseCreatingPayload,
  IExpenseEventEditingPayload,
} from '@/modules/Expenses/interfaces/Expenses.interface';
import { FeaturesManager } from '@/modules/Features/FeaturesManager';
import { ServiceError } from '@/modules/Items/ServiceError';
import { ERRORS } from './utils';

interface CostEntry {
  index: number;
  landedCost?: boolean;
  itemId?: number;
  expenseAccountId?: number;
}

@Injectable()
export class LandedCostEntriesSubscriber {
  constructor(private readonly features: FeaturesManager) {}

  /**
   * Checks landed costs submitted through the regular bill endpoints.
   */
  @OnEvent(events.bill.onCreating, { suppressErrors: false })
  @OnEvent(events.bill.onEditing, { suppressErrors: false })
  onBillChange(payload: IBillCreatingPayload | IBillEditingPayload) {
    return this.validateEntries(
      payload.billDTO.entries,
      'oldBill' in payload ? payload.oldBill.entries : [],
    );
  }

  /**
   * Checks landed costs submitted through the regular expense endpoints.
   */
  @OnEvent(events.expenses.onCreating, { suppressErrors: false })
  @OnEvent(events.expenses.onEditing, { suppressErrors: false })
  onExpenseChange(
    payload: IExpenseCreatingPayload | IExpenseEventEditingPayload,
  ) {
    return this.validateEntries(
      payload.expenseDTO.categories,
      'oldExpense' in payload ? payload.oldExpense.categories : [],
    );
  }

  /**
   * Allows an edit to retain existing landed cost flags without granting new ones.
   */
  private async validateEntries(entries: CostEntry[], previous: CostEntry[]) {
    const existing = new Map<number, CostEntry>();
    for (const entry of previous) {
      if (entry.landedCost) existing.set(entry.index, entry);
    }
    for (const [position, entry] of entries.entries()) {
      if (!entry.landedCost) continue;
      const index = entry.index ?? position + 1;
      const old = existing.get(index);
      if (
        old &&
        old.itemId === entry.itemId &&
        old.expenseAccountId === entry.expenseAccountId
      ) {
        existing.delete(index);
        continue;
      }
      if (await this.features.accessible(Features.LANDED_COST)) return;
      throw new ServiceError(
        ERRORS.LANDED_COST_FEATURE_NOT_ENABLED,
        'The landed cost feature is not enabled.',
      );
    }
  }
}
