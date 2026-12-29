import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { TenantConnectionFactory } from '../Analytics/services/TenantConnectionFactory';
import {
  IDEMPOTENCY_CLEANUP_QUEUE,
  IdempotencyCleanupProcessor,
} from './IdempotencyCleanup.processor';

@Module({
  imports: [BullModule.registerQueue({ name: IDEMPOTENCY_CLEANUP_QUEUE })],
  providers: [TenantConnectionFactory, IdempotencyCleanupProcessor],
})
export class IdempotencyRetentionModule {}
