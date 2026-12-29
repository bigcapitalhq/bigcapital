import {
  IManualJournalCreatingPayload,
  IManualJournalEditingPayload,
} from '@/modules/ManualJournals/types/ManualJournals.types';
import { ManualJournalBranchesValidator } from '../../integrations/ManualJournals/ManualJournalsBranchesValidator';
import { OnEvent } from '@nestjs/event-emitter';
import { Injectable } from '@nestjs/common';
import { events } from '@/common/events/events';
import { Features } from '@/common/types/Features';
import { FeaturesManager } from '../../../Features/FeaturesManager';

@Injectable()
export class ManualJournalBranchValidateSubscriber {
  constructor(
    private readonly validateManualJournalBranch: ManualJournalBranchesValidator,
    private readonly featuresManager: FeaturesManager,
  ) {}

  /**
   * Checks branch assignments before creating a manual journal.
   * @param {IManualJournalCreatingPayload} payload
   */
  @OnEvent(events.manualJournals.onCreating, { suppressErrors: false })
  async validateBranchExistanceOnBillCreating({
    manualJournalDTO,
    trx,
  }: IManualJournalCreatingPayload) {
    // Detarmines whether the multi-branches is accessible by tenant.
    const isAccessible = await this.featuresManager.accessible(
      Features.BRANCHES,
      trx,
    );
    // Can't continue if the multi-branches feature is inactive.
    if (!isAccessible) return;

    // Validates the entries whether have branch id.
    await this.validateManualJournalBranch.validateEntriesHasBranchId(
      manualJournalDTO,
    );
  }

  /**
   * Checks branch assignments before editing a manual journal.
   * @param {IManualJournalEditingPayload} payload
   */
  @OnEvent(events.manualJournals.onEditing, { suppressErrors: false })
  async validateBranchExistanceOnBillEditing({
    manualJournalDTO,
    trx,
  }: IManualJournalEditingPayload) {
    // Detarmines whether the multi-branches is accessible by tenant.
    const isAccessible = await this.featuresManager.accessible(
      Features.BRANCHES,
      trx,
    );
    // Can't continue if the multi-branches feature is inactive.
    if (!isAccessible) return;

    await this.validateManualJournalBranch.validateEntriesHasBranchId(
      manualJournalDTO,
    );
  }
}
