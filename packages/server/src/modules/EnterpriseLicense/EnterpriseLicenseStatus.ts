import { Injectable } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { events } from '@/common/events/events';

/** Holds one confirmed activation for all organizations in this Nest application. */
@Injectable()
export class EnterpriseLicenseStatus {
  private active = false;

  constructor(private readonly emitter: EventEmitter2) {}

  /**
   * The server starts locked until this process validates the installation key.
   */
  isActive(): boolean {
    return this.active;
  }

  /**
   * Records the result in memory and notifies all dashboards when access changes.
   */
  setActive(active: boolean): void {
    if (this.active === active) return;
    this.active = active;
    this.emitter.emit(events.settings.enterpriseLicenseChanged);
  }
}
