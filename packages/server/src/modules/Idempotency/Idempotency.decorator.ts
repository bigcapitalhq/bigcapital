import {
  applyDecorators,
  createParamDecorator,
  SetMetadata,
} from '@nestjs/common';
import type { ExecutionContext } from '@nestjs/common';
import { ApiConflictResponse, ApiHeader } from '@nestjs/swagger';
import type { Request } from 'express';
import type { Knex } from 'knex';
import { IDEMPOTENCY_RETENTION_HOURS } from './Idempotency.constants';

export const IDEMPOTENT_ROUTE = Symbol('idempotentRoute');
export const IDEMPOTENCY_TRANSACTION = Symbol('idempotencyTransaction');
export const IDEMPOTENCY_KEY_MAX_LENGTH = 255;

export interface IdempotencyRequest extends Request {
  [IDEMPOTENCY_TRANSACTION]?: Knex.Transaction;
}

export function Idempotent(): MethodDecorator {
  return applyDecorators(
    SetMetadata(IDEMPOTENT_ROUTE, true),
    ApiHeader({
      name: 'Idempotency-Key',
      required: false,
      description: `Reuse this key when retrying the same operation within ${IDEMPOTENCY_RETENTION_HOURS} hours.`,
      schema: {
        type: 'string',
        minLength: 1,
        maxLength: IDEMPOTENCY_KEY_MAX_LENGTH,
      },
    }),
    ApiConflictResponse({
      description:
        'The idempotency key was already used with different request parameters.',
    }),
  );
}

export const IdempotencyTransaction = createParamDecorator<
  undefined,
  ExecutionContext,
  Knex.Transaction | undefined
>(
  (_data, context) =>
    context.switchToHttp().getRequest<IdempotencyRequest>()[
      IDEMPOTENCY_TRANSACTION
    ],
);
