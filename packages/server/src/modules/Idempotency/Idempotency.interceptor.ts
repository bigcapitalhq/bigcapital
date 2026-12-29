import { createHash } from 'node:crypto';
import {
  BadRequestException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import type {
  CallHandler,
  ExecutionContext,
  NestInterceptor,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { isPlainObject } from 'lodash';
import { ClsService } from 'nestjs-cls';
import { firstValueFrom, from } from 'rxjs';
import type { Observable } from 'rxjs';
import {
  IDEMPOTENCY_KEY_MAX_LENGTH,
  IDEMPOTENCY_TRANSACTION,
  IDEMPOTENT_ROUTE,
} from './Idempotency.decorator';
import type { IdempotencyRequest } from './Idempotency.decorator';
import { IdempotencyService } from './Idempotency.service';

function hash(value: unknown): string {
  const canonicalJson = JSON.stringify(value, (_key, part) =>
    isPlainObject(part)
      ? Object.fromEntries(
          Object.keys(part)
            .sort()
            .map((key) => [key, part[key]]),
        )
      : part,
  );
  return createHash('sha256').update(canonicalJson).digest('hex');
}

@Injectable()
export class IdempotencyInterceptor implements NestInterceptor {
  constructor(
    private readonly reflector: Reflector,
    private readonly cls: ClsService,
    private readonly idempotency: IdempotencyService,
  ) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    if (!this.reflector.get<boolean>(IDEMPOTENT_ROUTE, context.getHandler())) {
      return next.handle();
    }

    const request = context.switchToHttp().getRequest<IdempotencyRequest>();
    const key = request.headers['idempotency-key'];
    if (key === undefined) {
      return next.handle();
    }
    if (
      typeof key !== 'string' ||
      key.length > IDEMPOTENCY_KEY_MAX_LENGTH ||
      !/^[!-~]+$/.test(key) ||
      key.includes(',')
    ) {
      throw new BadRequestException('Invalid Idempotency-Key header.');
    }

    const userId = this.cls.get<number>('userId');
    if (!userId) {
      throw new UnauthorizedException();
    }

    const scopeKey = hash([userId, request.method, request.route.path, key]);
    const requestHash = hash([request.params, request.query, request.body]);

    return from(
      this.idempotency.execute(scopeKey, requestHash, (trx) => {
        request[IDEMPOTENCY_TRANSACTION] = trx;
        return firstValueFrom(next.handle());
      }),
    );
  }
}
