import { ConflictException, Injectable } from '@nestjs/common';
import type { Knex } from 'knex';
import { UnitOfWork } from '@/modules/Tenancy/TenancyDB/UnitOfWork.service';
import { IsolationLevel } from '@/modules/Tenancy/TenancyDB/TransactionsHooks';
import {
  IDEMPOTENT_REQUESTS_TABLE,
  IDEMPOTENCY_EXPIRATION_CUTOFF_SQL,
} from './Idempotency.constants';

interface StoredResponse {
  body?: unknown;
}

interface IdempotentRequestRow {
  scopeKey: string;
  requestHash: string;
  response: string | StoredResponse | null;
  completedAt: Date;
}

@Injectable()
export class IdempotencyService {
  constructor(private readonly unitOfWork: UnitOfWork) {}

  execute(
    scopeKey: string,
    requestHash: string,
    work: (trx: Knex.Transaction) => Promise<unknown>,
  ): Promise<unknown> {
    return this.unitOfWork.withTransaction(
      async (trx) => {
        const requests = () =>
          trx<IdempotentRequestRow>(IDEMPOTENT_REQUESTS_TABLE);

        // The unique key serializes concurrent requests until the first commit or rollback.
        await requests()
          .insert({ scopeKey, requestHash })
          .onConflict('scopeKey')
          .merge(['scopeKey']);

        const request = await requests()
          .where({ scopeKey })
          .where('completedAt', '>', trx.raw(IDEMPOTENCY_EXPIRATION_CUTOFF_SQL))
          .first();
        if (request && request.requestHash !== requestHash) {
          throw new ConflictException(
            'The idempotency key was already used with different request parameters.',
          );
        }
        if (request?.response != null) {
          const response: StoredResponse =
            typeof request.response === 'string'
              ? JSON.parse(request.response)
              : request.response;
          return response.body;
        }

        const body = await work(trx);
        await requests()
          .where({ scopeKey })
          .update({
            requestHash,
            response: JSON.stringify({ body }),
            completedAt: trx.fn.now(3),
          });
        return body;
      },
      undefined,
      IsolationLevel.READ_COMMITTED,
    );
  }
}
