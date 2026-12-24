import { Body, Controller, HttpCode, Post } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { IsIn, IsInt, IsOptional, Max, Min } from 'class-validator';
import { EventTrackerService } from './EventTracker.service';

// Only these interactions can originate in the browser. Business outcomes are server-only.
const interactions = [
  'Workspace switched',
  'Document previewed',
  'Document downloaded',
  'Documents bulk downloaded',
  'Report printed',
  'Report exported',
  'Report filters applied',
  'Report comparison enabled',
  'Custom view created',
  'Audit log viewed',
  'Audit log filtered',
  'Upgrade prompt viewed',
  'Upgrade clicked',
  'Feature restriction encountered',
] as const;

const surfaces = [
  'go-menu',
  'go-checkout',
  'enterprise-menu',
  'license',
  'features',
  'woocommerce',
] as const;

class InteractionDto {
  static readonly forbidNonWhitelisted = true;
  static readonly redactValidationValues = true;

  @IsIn(interactions)
  event: (typeof interactions)[number];

  @IsOptional()
  @IsIn(surfaces)
  surface?: (typeof surfaces)[number];

  @IsOptional()
  @IsIn(['pdf'])
  format?: 'pdf';

  @IsOptional()
  @IsInt()
  @Min(2)
  @Max(100000)
  count?: number;
}

/** Receive a small set of browser actions under the normal authentication and workspace guards. */
@ApiExcludeController()
@Controller('interactions')
export class InteractionController {
  /** Resolve the actor exclusively from the authenticated request. */
  constructor(private readonly tracker: EventTrackerService) {}

  /** Select only permitted metadata and never relay an arbitrary client event or property bag. */
  @Post()
  @HttpCode(204)
  @Throttle({ default: { limit: 120, ttl: 60000 } })
  capture(@Body() { event, surface, count, format }: InteractionDto) {
    return this.tracker.trackEvent({
      event,
      properties: {
        ...(surface && { surface }),
        ...(format &&
          (event === 'Report printed' || event === 'Report exported') && {
            format,
          }),
        ...(event === 'Documents bulk downloaded' &&
          count && { isBulk: true, recordCount: count }),
      },
    });
  }
}
