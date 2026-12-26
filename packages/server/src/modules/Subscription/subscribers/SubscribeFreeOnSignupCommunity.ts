import { OnEvent } from '@nestjs/event-emitter';
import { Injectable } from '@nestjs/common';
import { events } from '@/common/events/events';
import { isCloudDeployment } from '@/utils/deployment';
import { SubscriptionApplication } from '../SubscriptionApplication';

@Injectable()
export class SubscribeFreeOnSignupCommunity {
  constructor(private readonly subscriptionApp: SubscriptionApplication) {}

  /**
   * Creates a new free subscription once the user signup if the app is self-hosted.
   * @param {IAuthSignedUpEventPayload}
   * @returns {Promise<void>}
   */
  @OnEvent(events.auth.signUp)
  async subscribeFreeOnSigupCommunity({
    signupDTO: _signupDTO,
    tenant: _tenant,
    user: _user,
  }) {
    if (isCloudDeployment()) return null;

    await this.subscriptionApp.createNewSubscription('free');
  }
}
