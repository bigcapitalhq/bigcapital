import {
  type CallHandler,
  type ExecutionContext,
  HttpException,
  HttpStatus,
  Injectable,
  type NestInterceptor,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { get } from 'lodash';
import { NotFoundError } from 'objection';
import { type Observable, tap } from 'rxjs';
import { events } from '@/common/events/events';
import { ServiceError } from '../Items/ServiceError';
import { ERRORS as SUBSCRIPTION_ERRORS } from '../Subscription/types';
import { getImportableService } from './decorators/Import.decorator';
import type { ImportFailedPayload } from './interfaces';
import { ERRORS, sanitizeResourceName } from './_utils';

export const ImportStage =
  Reflector.createDecorator<ImportFailedPayload['stage']>();

const importErrors = new Set([
  ...Object.values(ERRORS),
  'IMPORTED_FILE_EXTENSION_INVALID',
  'RESOURCE_MODEL_NOT_FOUND',
]);

/**
 * Reduce exceptions to bounded codes without forwarding their messages, values or payloads.
 */
function importErrorCode(error: unknown): string {
  if (error instanceof ServiceError && importErrors.has(error.errorType)) {
    return error.errorType;
  }
  if (error instanceof NotFoundError) return 'IMPORT_NOT_FOUND';
  if (Array.isArray(error)) return 'VALIDATION_ERROR';
  if (error instanceof HttpException) {
    if (
      get(error.getResponse(), 'errors[0].type') ===
      SUBSCRIPTION_ERRORS.TRANSACTION_LIMIT_REACHED
    ) {
      return 'TRANSACTION_LIMIT_REACHED';
    }
    return HttpStatus[error.getStatus()] ?? 'HTTP_ERROR';
  }
  return 'UNKNOWN_ERROR';
}

/** Observe failed import requests, including multipart rejections before the upload action. */
@Injectable()
export class ImportFailureInterceptor implements NestInterceptor {
  /**
   * Identify the import step and notify subscribers through the application event bus.
   */
  constructor(
    private readonly reflector: Reflector,
    private readonly eventEmitter: EventEmitter2,
  ) {}

  /**
   * Report the failure once while preserving the original exception for the HTTP filters.
   */
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const stage = this.reflector.get(ImportStage, context.getHandler());
    if (!stage) return next.handle();

    const request = context.switchToHttp().getRequest<{
      params: { import_id?: string };
      body?: { resource?: unknown };
    }>();
    return next.handle().pipe(
      tap({
        /**
         * Only recognize registered resources and server-generated import IDs.
         */
        error: (error: unknown) => {
          const payload: ImportFailedPayload = {
            stage,
            errorCode: importErrorCode(error),
          };
          const id = request.params.import_id;
          if (id && /^\d{13}-\d{1,10}$/.test(id)) payload.importId = id;
          const resource = request.body?.resource;
          if (
            stage === 'upload' &&
            typeof resource === 'string' &&
            resource.length <= 100
          ) {
            const name = sanitizeResourceName(resource);
            if (getImportableService(name)) payload.resource = name;
          }
          this.eventEmitter.emit(events.import.onFailed, payload);
        },
      }),
    );
  }
}
