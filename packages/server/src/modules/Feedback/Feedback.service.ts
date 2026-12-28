import { randomUUID } from 'node:crypto';
import {
  Injectable,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { v7 as uuidv7 } from 'uuid';
import { EventTrackerService } from '../EventsTracker/EventTracker.service';
import { FEEDBACK_SUBMITTED } from '../EventsTracker/event-tracker';
import { TenancyContext } from '../Tenancy/TenancyContext.service';
import type { SubmitFeedbackDto } from './SubmitFeedback.dto';

const SENTIMENTS = {
  1: 'terrible',
  2: 'poor',
  3: 'good',
  4: 'great',
} satisfies Record<NonNullable<SubmitFeedbackDto['rating']>, string>;

@Injectable()
export class FeedbackService {
  /**
   * Reuse the configured PostHog project and the workspace's analytics identity.
   */
  constructor(
    private readonly config: ConfigService,
    private readonly tenancy: TenancyContext,
    private readonly tracker: EventTrackerService,
  ) {}

  /**
   * Expose availability to the dashboard without exposing the project token.
   */
  isEnabled(): boolean {
    return Boolean(this.config.get<string>('posthog.apiKey')?.trim());
  }

  /**
   * Attach only the authenticated identity and the fields explicitly shared by the user.
   */
  async submit({ topic, message, rating }: SubmitFeedbackDto): Promise<void> {
    if (!this.isEnabled()) {
      throw new ServiceUnavailableException('Feedback is not configured.');
    }
    const [tenant, user] = await Promise.all([
      this.tenancy.getTenant(),
      this.tenancy.getSystemUser(),
    ]);
    if (!tenant || !user) {
      throw new UnauthorizedException();
    }
    await this.send(this.tracker.getDistinctId(tenant.id, user.id), {
      topic,
      message,
      ...(rating !== undefined && { rating, sentiment: SENTIMENTS[rating] }),
      source: 'dashboard_help',
      tenantId: tenant.id,
      userId: user.id,
    });
  }

  /**
   * Wait for a per-event result because the shared analytics queue cannot confirm delivery.
   */
  private async send(
    distinctId: string,
    properties: Record<string, string | number>,
  ): Promise<void> {
    const host = this.config.get<string>('posthog.host').replace(/\/+$/, '');
    const token = this.config.get<string>('posthog.apiKey').trim();
    const uuid = uuidv7();
    const timestamp = new Date().toISOString();
    const event = {
      event: FEEDBACK_SUBMITTED,
      distinct_id: distinctId,
      uuid,
      timestamp,
      properties,
    };

    try {
      const response = await fetch(`${host}/i/v1/analytics/events`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
          'User-Agent': 'Bigcapital',
          'PostHog-Sdk-Info': 'bigcapital-feedback/1.0',
          'PostHog-Request-Id': randomUUID(),
          'PostHog-Attempt': '1',
          'PostHog-Request-Timestamp': timestamp,
        },
        body: JSON.stringify({ created_at: timestamp, batch: [event] }),
        signal: AbortSignal.timeout(8000),
        redirect: 'error',
      });
      const data = await response.json();
      const result = data?.results?.[uuid]?.result;
      // Capture v1 can drop an event even on HTTP 200. Warnings mean it was stored.
      if (response.ok && (result === 'ok' || result === 'warning')) return;
    } catch {
      // Keep feedback text, credentials and upstream errors out of logs and responses.
    }
    throw new ServiceUnavailableException('Could not submit feedback.');
  }
}
