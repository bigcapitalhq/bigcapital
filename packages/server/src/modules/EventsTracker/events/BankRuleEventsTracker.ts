import type { Knex } from 'knex';
import {
  IBankRuleEventCreatedPayload,
  IBankRuleEventEditedPayload,
  IBankRuleEventDeletedPayload,
} from '../../BankRules/types';
import { EventTrackerService } from '../EventTracker.service';
import { events } from '@/common/events/events';
import {
  BANK_RULES_REORDERED,
  BANK_RULE_APPLIED,
  BANK_RULE_REVERTED,
  BANK_RULE_CREATED,
  BANK_RULE_EDITED,
  BANK_RULE_DELETED,
} from '../event-tracker';
import { Injectable } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';

@Injectable()
export class BankRuleEventsTracker {
  constructor(public readonly posthog: EventTrackerService) {}

  /** Records the bank operation only after commit. */
  @OnEvent(events.bankRules.onCreated)
  public handleTrackBankRuleCreatedEvent({
    trx,
  }: IBankRuleEventCreatedPayload) {
    this.posthog.trackEventAfterCommit(trx, {
      event: BANK_RULE_CREATED,
      properties: {},
    });
  }

  /** Records the bank operation only after commit. */
  @OnEvent(events.bankRules.onEdited)
  public handleTrackEditedBankRuleEvent({ trx }: IBankRuleEventEditedPayload) {
    this.posthog.trackEventAfterCommit(trx, {
      event: BANK_RULE_EDITED,
      properties: {},
    });
  }

  /** Records the bank operation only after commit. */
  @OnEvent(events.bankRules.onDeleted)
  public handleTrackDeletedBankRuleEvent({
    trx,
  }: IBankRuleEventDeletedPayload) {
    this.posthog.trackEventAfterCommit(trx, {
      event: BANK_RULE_DELETED,
      properties: {},
    });
  }

  /** Records the bank rules reordered event. */
  @OnEvent(events.bankRules.onReordered)
  trackReordered() {
    this.posthog.trackEvent({ event: BANK_RULES_REORDERED });
  }

  /** Records the bank rule applied event. */
  @OnEvent(events.bankRecognize.onRecognized)
  trackRecognized({ trx }: { trx?: Knex.Transaction } = {}) {
    this.posthog.trackEventAfterCommit(trx, { event: BANK_RULE_APPLIED });
  }

  /** Records the bank rule reverted event. */
  @OnEvent(events.bankRecognize.onReverted)
  trackReverted({ trx }: { trx?: Knex.Transaction } = {}) {
    this.posthog.trackEventAfterCommit(trx, { event: BANK_RULE_REVERTED });
  }
}
