import { OnEvent } from '@nestjs/event-emitter';
import { Injectable } from '@nestjs/common';
import {
  IManualJournalEventCreatedPayload,
  IManualJournalEventEditedPayload,
  IManualJournalEventPublishedPayload,
  IManualJournalEventDeletedPayload,
} from '../types/ManualJournals.types';
import { ManualJournalGLEntries } from './ManualJournalGLEntries';
import { AutoIncrementManualJournal } from './AutoIncrementManualJournal.service';
import { events } from '@/common/events/events';

@Injectable()
export class ManualJournalWriteGLSubscriber {
  /**
   * @param {ManualJournalGLEntries} manualJournalGLEntries - The manual journal GL entries service.
   * @param {AutoIncrementManualJournal} manualJournalAutoIncrement - The manual journal auto increment service.
   */
  constructor(
    private manualJournalGLEntries: ManualJournalGLEntries,
    private manualJournalAutoIncrement: AutoIncrementManualJournal,
  ) {}

  /**
   * Handle manual journal created event.
   * @param {IManualJournalEventCreatedPayload} payload -
   * @returns {Promise<void>}
   */
  @OnEvent(events.manualJournals.onCreated, { suppressErrors: false })
  public async handleWriteJournalEntriesOnCreated({
    manualJournal,
    trx,
  }: IManualJournalEventCreatedPayload) {
    if (!manualJournal.publishedAt) return;

    await this.manualJournalGLEntries.createManualJournalGLEntries(
      manualJournal.id,
      trx,
    );
  }

  /**
   * Handles the manual journal next number increment once the journal be created.
   * @param {IManualJournalEventCreatedPayload} payload -
   * @return {Promise<void>}
   */
  @OnEvent(events.manualJournals.onCreated, { suppressErrors: false })
  public async handleJournalNumberIncrement({
    trx,
  }: IManualJournalEventCreatedPayload) {
    await this.manualJournalAutoIncrement.incrementNextJournalNumber(trx);
  }

  /**
   * Reposts the editable lines and keeps cleared journal entries in place.
   * @param {IManualJournalEventEditedPayload}
   * @return {Promise<void>}
   */
  @OnEvent(events.manualJournals.onEdited, { suppressErrors: false })
  public async handleRewriteJournalEntriesOnEdited({
    manualJournal,
    retained,
    trx,
  }: IManualJournalEventEditedPayload) {
    if (manualJournal.publishedAt) {
      await this.manualJournalGLEntries.editManualJournalGLEntries(
        manualJournal.id,
        retained,
        trx,
      );
    }
  }

  /**
   * Posts a manual journal when it is published.
   * @param {IManualJournalEventPublishedPayload} payload -
   * @return {Promise<void>}
   */
  @OnEvent(events.manualJournals.onPublished, { suppressErrors: false })
  public async handleWriteJournalEntriesOnPublished({
    manualJournal,
    trx,
  }: IManualJournalEventPublishedPayload) {
    await this.manualJournalGLEntries.createManualJournalGLEntries(
      manualJournal.id,
      trx,
    );
  }

  /**
   * Handle manual journal deleted event.
   * @param {IManualJournalEventDeletedPayload} payload -
   */
  @OnEvent(events.manualJournals.onDeleted, { suppressErrors: false })
  public async handleRevertJournalEntries({
    manualJournalId,
    trx,
  }: IManualJournalEventDeletedPayload) {
    await this.manualJournalGLEntries.revertManualJournalGLEntries(
      manualJournalId,
      trx,
    );
  }
}
