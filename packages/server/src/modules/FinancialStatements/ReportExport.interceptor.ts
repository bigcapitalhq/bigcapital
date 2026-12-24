import {
  type CallHandler,
  type ExecutionContext,
  Injectable,
  type NestInterceptor,
} from '@nestjs/common';
import { PATH_METADATA } from '@nestjs/common/constants';
import { Reflector } from '@nestjs/core';
import { EventEmitter2 } from '@nestjs/event-emitter';
import type { Response } from 'express';
import { tap } from 'rxjs';
import { trackWorkflow } from '@/modules/EventsTracker/workflow-events';

const exportFormats = new Map([
  ['text/csv', 'csv'],
  ['application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'xlsx'],
  // The two vendor reports use this shorter response MIME type.
  ['application/vnd.openxmlformats', 'xlsx'],
]);

@Injectable()
export class ReportExportInterceptor implements NestInterceptor {
  /** Read report identifiers from controller metadata independently of request input. */
  constructor(
    private readonly reflector: Reflector,
    private readonly eventEmitter: EventEmitter2,
  ) {}

  /** Track only completed spreadsheet responses, leaving print previews and PDF downloads to the UI. */
  intercept(context: ExecutionContext, next: CallHandler) {
    if (context.getType() !== 'http') return next.handle();
    const path = this.reflector.get<string>(PATH_METADATA, context.getClass());
    const report =
      typeof path === 'string' && /^\/?reports\/([a-z-]+)$/.exec(path)?.[1];
    if (!report) return next.handle();

    const response = context.switchToHttp().getResponse<Response>();
    return next.handle().pipe(
      tap({
        /** Classify the negotiated response, never the requested format or attachment filename. */
        complete: () => {
          if (!response.writableEnded || response.statusCode !== 200) return;
          const mime = response.get('Content-Type')?.split(';')[0];
          const format = exportFormats.get(mime);
          if (format) {
            trackWorkflow(this.eventEmitter, 'Report exported', {
              properties: { report, format },
            });
          }
        },
      }),
    );
  }
}
