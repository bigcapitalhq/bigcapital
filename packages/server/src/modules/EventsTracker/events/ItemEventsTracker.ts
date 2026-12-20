import { Injectable, Logger } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import type { Knex } from 'knex';
import type {
  IItemEventCreatedPayload,
  IItemEventEditedPayload,
  IItemEventDeletedPayload,
  IItemImagesAddedPayload,
  IItemImagesLinkedPayload,
  IItemImageDeletedPayload,
} from '@/interfaces/Item';
import { EventTrackerService } from '../EventTracker.service';
import { events } from '@/common/events/events';
import { runAfterTransaction } from '@/modules/Tenancy/TenancyDB/TransactionsHooks';
import {
  ITEM_EVENT_CREATED,
  ITEM_EVENT_EDITED,
  ITEM_EVENT_DELETED,
  ITEM_EVENT_VIEWED,
  ITEM_IMAGES_ADDED,
  ITEM_IMAGES_LINKED,
  ITEM_IMAGES_UNLINKED,
  ITEM_IMAGES_REORDERED,
  ITEM_IMAGE_DELETED,
} from '../event-tracker';

/** Detect changes in the relative order of retained photos, ignoring additions and removals. */
function hasReorderedImages({
  oldImages,
  imageOrder,
}: IItemImagesLinkedPayload) {
  if (!imageOrder) return false;
  let previousPosition = -1;
  for (const { id } of oldImages) {
    const position = imageOrder.indexOf(id);
    if (position === -1) continue;
    if (position < previousPosition) return true;
    previousPosition = position;
  }
  return false;
}

@Injectable()
export class ItemEventsTracker {
  private readonly logger = new Logger(ItemEventsTracker.name);

  /** Use the shared tracker for workspace and user attribution. */
  constructor(public readonly posthog: EventTrackerService) {}

  @OnEvent(events.item.onCreated)
  public handleTrackItemCreatedEvent({}: IItemEventCreatedPayload) {
    this.posthog.trackEvent({
      event: ITEM_EVENT_CREATED,
      properties: {},
    });
  }

  @OnEvent(events.item.onEdited)
  public handleTrackEditedItemEvent({}: IItemEventEditedPayload) {
    this.posthog.trackEvent({
      event: ITEM_EVENT_EDITED,
      properties: {},
    });
  }

  @OnEvent(events.item.onDeleted)
  public handleTrackDeletedItemEvent({}: IItemEventDeletedPayload) {
    this.posthog.trackEvent({
      event: ITEM_EVENT_DELETED,
      properties: {},
    });
  }

  @OnEvent(events.item.onViewed)
  public handleTrackViewedItemEvent({}: IItemEventDeletedPayload) {
    this.posthog.trackEvent({
      event: ITEM_EVENT_VIEWED,
      properties: {},
    });
  }

  /** Count each uploaded batch once, including uploads to the unlinked library. */
  @OnEvent(events.itemImage.onAdded)
  public handleTrackItemImagesAddedEvent({
    itemId,
    images,
    trx,
  }: IItemImagesAddedPayload) {
    this.trackImageEvent(trx, ITEM_IMAGES_ADDED, {
      imageCount: images.length,
      directUpload: itemId != null,
    });
  }

  /** Track each change made by a gallery save, skipping unchanged selections. */
  @OnEvent(events.itemImage.onLinked)
  public handleTrackItemImagesLinkedEvent(payload: IItemImagesLinkedPayload) {
    const { trx, links, removedImageIds, oldImages, images } = payload;
    const gallery = {
      imageCount: images.length,
      coverChanged: oldImages[0]?.id !== images[0]?.id,
    };
    if (links.length) {
      this.trackImageEvent(trx, ITEM_IMAGES_LINKED, {
        ...gallery,
        linkedCount: links.length,
      });
    }
    if (removedImageIds.length) {
      this.trackImageEvent(trx, ITEM_IMAGES_UNLINKED, {
        ...gallery,
        unlinkedCount: removedImageIds.length,
      });
    }
    if (hasReorderedImages(payload)) {
      this.trackImageEvent(trx, ITEM_IMAGES_REORDERED, gallery);
    }
  }

  /** Count permanent deletions separately from pictures returned to the library. */
  @OnEvent(events.itemImage.onDeleted)
  public handleTrackItemImageDeletedEvent({
    trx,
    images,
  }: IItemImageDeletedPayload) {
    this.trackImageEvent(trx, ITEM_IMAGE_DELETED, {
      remainingImageCount: images.length,
    });
  }

  /** Capture only aggregate image properties after the tenant transaction commits. */
  private trackImageEvent(
    trx: Knex.Transaction,
    event: string,
    properties: Record<string, number | boolean>,
  ) {
    runAfterTransaction(
      trx,
      /** Isolate tracking and identity lookup failures from the item operation. */
      async () => {
        try {
          await this.posthog.trackEvent({ event, properties });
        } catch {
          this.logger.warn(`Could not track PostHog event "${event}".`);
        }
      },
    );
  }
}
