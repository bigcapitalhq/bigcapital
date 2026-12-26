import { Injectable, Logger } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import type { Knex } from 'knex';
import { events } from '@/common/events/events';
import { Features } from '@/common/types/Features';
import type { IBranchesActivatedPayload } from '@/modules/Branches/Branches.types';
import type { PreferencesChangedPayload } from '@/modules/Settings/Settings.types';
import { runAfterTransaction } from '@/modules/Tenancy/TenancyDB/TransactionsHooks';
import type { IWarehousesActivatedPayload } from '@/modules/Warehouses/Warehouse.types';
import { EventTrackerService } from '../EventTracker.service';
import { PREFERENCE_CHANGED } from '../event-tracker';

@Injectable()
export class PreferencesEventsTracker {
  private readonly logger = new Logger(PreferencesEventsTracker.name);

  /** Use the shared PostHog identity and opt-out handling. */
  constructor(private readonly posthog: EventTrackerService) {}

  /** The branches setup command enables the feature outside the settings form. */
  @OnEvent(events.branch.onActivated)
  public trackBranches({ trx }: IBranchesActivatedPayload): void {
    this.trackActivation(trx, Features.BRANCHES);
  }

  /** The warehouses setup command enables the feature outside the settings form. */
  @OnEvent(events.warehouse.onActivated)
  public trackWarehouses({ trx }: IWarehousesActivatedPayload): void {
    this.trackActivation(trx, Features.WAREHOUSES);
  }

  /** Count feature activation only after the setup transaction commits. */
  private trackActivation(trx: Knex.Transaction, key: Features): void {
    runAfterTransaction(
      trx,
      /** Reuse the same event shape as a switch enabled in Preferences. */
      () =>
        this.trackChanges({
          changes: [{ group: 'features', key, enabled: true }],
        }),
    );
  }

  /** Capture one event per changed preference without forwarding the submitted values. */
  @OnEvent(events.settings.preferencesChanged)
  @OnEvent(events.organization.metadataUpdated)
  public async trackChanges({
    changes,
  }: PreferencesChangedPayload): Promise<void> {
    try {
      await this.posthog.trackEvents(
        changes.map(
          /** Only switch states are safe to include alongside the field identifiers. */
          ({ group, key, enabled }) => ({
            event: PREFERENCE_CHANGED,
            properties: {
              preferenceGroup: group,
              preferenceKey: key,
              ...(typeof enabled === 'boolean' && { enabled }),
            },
          }),
        ),
      );
    } catch {
      this.logger.warn('Could not track PostHog preference changes.');
    }
  }
}
