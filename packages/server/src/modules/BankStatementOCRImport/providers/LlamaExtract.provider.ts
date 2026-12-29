import { setTimeout as delay } from 'node:timers/promises';
import {
  BadGatewayException,
  GatewayTimeoutException,
  Inject,
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { z } from 'zod/v4';
import { extractionConfiguration } from '../BankStatementExtraction.schema';
import {
  statementConfig,
  type StatementConfig,
} from '../BankStatementOCRImport.config';
import { readExtractionResult } from './LlamaExtractResult';

const filesPath = '/api/v1/beta/files';
const extractPath = '/api/v2/extract';
const resourceId = z.string().regex(/^[\w-]+$/);
const resource = z.object({ id: resourceId });
const savedId = resourceId.nullish();
const jobStatus = z.object({
  status: z.enum(['PENDING', 'RUNNING', 'COMPLETED', 'FAILED', 'CANCELLED']),
});
type StatementFile = Pick<Express.Multer.File, 'buffer' | 'mimetype'>;
type ProviderConfig = Pick<
  StatementConfig,
  'enabled' | 'apiKey' | 'baseUrl' | 'projectId' | 'timeoutMs'
>;

/** A worker can resume a saved upload or extraction and manage cleanup after committing its draft. */
export interface ExtractionLifecycle {
  /** Reuse an uploaded file after an interrupted submission. */
  fileId?: string | null;
  /** Resume polling an existing extraction without spending more credits. */
  jobId?: string | null;
  /** Save the uploaded file ID before submitting a paid job. */
  onFile(id: string): Promise<void>;
  /** Save the extraction ID before the first poll. */
  onJob(id: string): Promise<void>;
  /** Stop processing if the draft was cancelled. */
  isCancelled(): Promise<boolean>;
}

@Injectable()
export class LlamaExtractProvider {
  private readonly logger = new Logger(LlamaExtractProvider.name);

  /** Supplies the server credentials and the overall scan deadline. */
  constructor(
    @Inject(statementConfig.KEY) private readonly config: ProviderConfig,
  ) {}

  /**
   * Uploads or resumes one document and waits for its structured result within a single deadline.
   * @param file - Validated statement bytes and MIME type.
   * @param disconnect - Abort processing when a preview request disconnects.
   * @param lifecycle - Persisted worker state that takes ownership of saved resources.
   */
  public async extract(
    file: StatementFile,
    disconnect?: AbortSignal,
    lifecycle?: ExtractionLifecycle,
  ): Promise<ReturnType<typeof readExtractionResult>> {
    if (!this.config.enabled || !this.config.apiKey) {
      throw new ServiceUnavailableException(
        'Bank statement OCR is disabled or unconfigured.',
      );
    }
    const deadline = AbortSignal.timeout(this.config.timeoutMs);
    const signal = disconnect
      ? AbortSignal.any([deadline, disconnect])
      : deadline;
    let fileId: string | null = null;
    let jobId: string | null = null;
    let terminal = false;

    try {
      fileId = savedId.parse(lifecycle?.fileId) ?? null;
      jobId = savedId.parse(lifecycle?.jobId) ?? null;

      if (!jobId) {
        if (!fileId) {
          await this.checkCancellation(lifecycle);
          fileId = await this.upload(file, signal);
          if (lifecycle) await this.record(lifecycle, 'file', fileId);
        }
        await this.checkCancellation(lifecycle);
        jobId = await this.startJob(fileId, signal);
        if (lifecycle) await this.record(lifecycle, 'job', jobId);
      }
      const { status, payload } = await this.waitForResult(
        jobId,
        signal,
        lifecycle,
      );
      terminal = true;
      if (status !== 'COMPLETED')
        throw new BadGatewayException('Bank statement extraction failed.');
      return readExtractionResult(payload);
    } catch (error) {
      if (signal.aborted)
        throw new GatewayTimeoutException(
          'Bank statement extraction interrupted or timed out.',
        );
      if (
        error instanceof ServiceUnavailableException ||
        error instanceof BadGatewayException
      )
        throw error;
      throw new BadGatewayException('Bank statement extraction failed.');
    } finally {
      if (!lifecycle) await this.release(fileId, jobId, !terminal);
    }
  }

  /** Release a newly created resource if the worker cannot persist its ID for cleanup. */
  private async record(
    lifecycle: ExtractionLifecycle,
    kind: 'file' | 'job',
    id: string,
  ): Promise<void> {
    try {
      if (kind === 'file') await lifecycle.onFile(id);
      else await lifecycle.onJob(id);
    } catch (error) {
      if (kind === 'file') await this.release(id, null);
      else await this.release(null, id, true);
      throw error;
    }
  }

  /** Stop before making another provider request for a discarded draft. */
  private async checkCancellation(
    lifecycle?: ExtractionLifecycle,
  ): Promise<void> {
    if (await lifecycle?.isCancelled()) {
      throw new BadGatewayException('Bank statement extraction failed.');
    }
  }

  /** Uploads the bytes with a neutral name so private client filenames stay local. */
  private async upload(
    file: StatementFile,
    signal: AbortSignal,
  ): Promise<string> {
    const extension = file.mimetype.split('/')[1];
    const form = new FormData();
    form.set('purpose', 'extract');
    form.set(
      'file',
      new Blob([file.buffer], { type: file.mimetype }),
      'statement.' + extension,
    );
    const response = await this.request(filesPath, {
      method: 'POST',
      body: form,
      signal,
    });
    return resource.parse(await response.json()).id;
  }

  /** Creates a single billable job with the inline bank statement schema. */
  private async startJob(fileId: string, signal: AbortSignal): Promise<string> {
    const response = await this.request(extractPath, {
      method: 'POST',
      signal,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        file_input: fileId,
        configuration: extractionConfiguration,
      }),
    });
    return resource.parse(await response.json()).id;
  }

  /** Polls the existing job until it finishes or the scan deadline expires. */
  private async waitForResult(
    jobId: string,
    signal: AbortSignal,
    lifecycle?: ExtractionLifecycle,
  ) {
    const path =
      extractPath + '/' + jobId + '?expand=extract_metadata&expand=usage';
    for (;;) {
      await this.checkCancellation(lifecycle);
      const response = await this.request(path, { signal });
      const payload: unknown = await response.json();
      const { status } = jobStatus.parse(payload);
      if (status !== 'PENDING' && status !== 'RUNNING')
        return { status, payload };
      await delay(1500, undefined, { signal });
    }
  }

  /** Restricts credentials to LlamaCloud and refuses cross-origin redirects. */
  private send(path: string, init: RequestInit): Promise<Response> {
    const url = new URL(path, this.config.baseUrl);
    if (this.config.projectId)
      url.searchParams.set('project_id', this.config.projectId);
    const headers = new Headers(init.headers);
    headers.set('Authorization', 'Bearer ' + this.config.apiKey);
    return fetch(url, { ...init, headers, redirect: 'error' });
  }

  /** Keeps provider error bodies private when an extraction request fails. */
  private async request(path: string, init: RequestInit): Promise<Response> {
    const response = await this.send(path, init);
    if (!response.ok) {
      await response.body?.cancel();
      if ([401, 403, 429].includes(response.status)) {
        throw new ServiceUnavailableException(
          'Bank statement OCR is unavailable. Check provider credentials and limits.',
        );
      }
      throw new BadGatewayException('Bank statement extraction failed.');
    }
    return response;
  }

  /**
   * Attempts each cleanup independently so a failed cancellation never prevents file deletion.
   * @param fileId - Raw provider file ID if an upload was created.
   * @param jobId - Raw provider job ID if extraction started.
   * @param cancel - Attempt to stop an unfinished job before deleting it.
   * @returns Whether every supplied resource was deleted or already absent.
   */
  public async release(
    fileId: string | null,
    jobId: string | null,
    cancel = false,
  ): Promise<boolean> {
    if (fileId === null && jobId === null) return true;
    // Disabling new scans still permits deletion of previously uploaded statements.
    if (!this.config.apiKey) return false;

    let jobRemoved = jobId === null;
    if (resourceId.safeParse(jobId).success) {
      const jobPath = extractPath + '/' + jobId;
      if (cancel) await this.cleanup(jobPath + '/cancel', 'POST');
      jobRemoved = await this.cleanup(jobPath, 'DELETE');
    }
    let fileRemoved = fileId === null;
    if (resourceId.safeParse(fileId).success) {
      fileRemoved = await this.cleanup(filesPath + '/' + fileId, 'DELETE');
    }
    return jobRemoved && fileRemoved;
  }

  /** Treat missing resources as cleaned up so interrupted deletions can be retried. */
  private async cleanup(
    path: string,
    method: 'POST' | 'DELETE',
  ): Promise<boolean> {
    try {
      const response = await this.send(path, {
        method,
        signal: AbortSignal.timeout(5000),
      });
      await response.body?.cancel();
      if (response.ok || response.status === 404) return true;
    } catch {
      // Network failures and non-success responses share the same retry policy.
    }
    this.logger.warn('LlamaCloud cleanup failed for ' + method);
    return false;
  }
}
