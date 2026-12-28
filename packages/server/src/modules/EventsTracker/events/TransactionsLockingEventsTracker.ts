import { Injectable } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { events } from '@/common/events/events';
import type {
  ITransactionsLocked,
  ITransactionsLockingCanceled,
  ITransactionsLockingPartialUnlockCanceled,
  ITransactionsLockingPartialUnlocked,
} from '@/modules/TransactionsLocking/types/TransactionsLocking.types';
import { EventTrackerService } from '../EventTracker.service';
import {
  TRANSACTIONS_LOCKING_LOCKED,
  TRANSACTIONS_LOCKING_LOCKING_CANCELLED,
  TRANSACTIONS_LOCKING_PARTIALLY_UNLOCK_CANCELLED,
  TRANSACTIONS_LOCKING_PARTIALLY_UNLOCKED,
} from '../event-tracker';

@Injectable()
export class TransactionsLockingEventsTracker {
  /**
   * Use the shared tracker to identify the workspace and user.
   */
  constructor(public readonly posthog: EventTrackerService) {}

  /**
   * Track a saved lock without disclosing its cutoff date or reason.
   */
  @OnEvent(events.transactionsLocking.locked)
  public handleTransactionsLockingLockedEvent({ module }: ITransactionsLocked) {
    return this.posthog.trackEvent({
      event: TRANSACTIONS_LOCKING_LOCKED,
      properties: { module },
    });
  }

  /**
   * Track removal of a module's lock.
   */
  @OnEvent(events.transactionsLocking.lockCanceled)
  public handleTransactionsLockingCancelledEvent({
    module,
  }: ITransactionsLockingCanceled) {
    return this.posthog.trackEvent({
      event: TRANSACTIONS_LOCKING_LOCKING_CANCELLED,
      properties: { module },
    });
  }

  /**
   * Track a temporary unlock without forwarding the date range.
   */
  @OnEvent(events.transactionsLocking.partialUnlocked)
  public handleTransactionsLockingPartiallyUnlockedEvent({
    module,
  }: ITransactionsLockingPartialUnlocked) {
    return this.posthog.trackEvent({
      event: TRANSACTIONS_LOCKING_PARTIALLY_UNLOCKED,
      properties: { module },
    });
  }

  /**
   * Track cancellation of a temporary unlock.
   */
  @OnEvent(events.transactionsLocking.partialUnlockCanceled)
  public handleTransactionsLockingPartiallyUnlockCancelledEvent({
    module,
  }: ITransactionsLockingPartialUnlockCanceled) {
    return this.posthog.trackEvent({
      event: TRANSACTIONS_LOCKING_PARTIALLY_UNLOCK_CANCELLED,
      properties: { module },
    });
  }
}
