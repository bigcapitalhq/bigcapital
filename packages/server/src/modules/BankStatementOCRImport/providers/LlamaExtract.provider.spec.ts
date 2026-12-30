import * as timers from 'node:timers/promises';
import {
  BadGatewayException,
  GatewayTimeoutException,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { LlamaExtractProvider } from './LlamaExtract.provider';
import { statementConfig } from '../BankStatementOCRImport.config';

const config = {
  enabled: true,
  apiKey: 'test-only',
  baseUrl: 'https://api.cloud.eu.llamaindex.ai',
  projectId: 'project-1',
  timeoutMs: 120000,
  maxPages: 50,
  maxFileSizeMb: 20,
};
const file = { buffer: Buffer.from('statement bytes'), mimetype: 'image/png' };
const statement = {
  bankName: null,
  currency: 'USD',
  statementStartDate: null,
  statementEndDate: null,
  openingBalance: '0.00',
  closingBalance: '17.50',
  transactions: [
    {
      date: '2026-11-08',
      description: 'Refund',
      referenceNo: null,
      deposit: null,
      withdrawal: null,
      credit: '17.50',
      debit: null,
      amount: null,
      balance: '17.50',
    },
  ],
};

/** Exercise the actual LlamaCloud wire protocol without transmitting financial data. */
describe('LlamaExtractProvider', () => {
  let fetchMock: jest.SpiedFunction<typeof fetch>;

  /** Intercept every request including deletion of data after a failure. */
  beforeEach(() => {
    fetchMock = jest
      .spyOn(global, 'fetch')
      .mockRejectedValue(new Error('Unexpected request'));
  });
  /** Restore the network client after each isolated case. */
  afterEach(() => {
    jest.restoreAllMocks();
  });

  /** Select only recognized endpoints and keep unknown regions disabled. */
  it.each([
    ['eu', true, 'https://api.cloud.eu.llamaindex.ai'],
    ['na', true, 'https://api.cloud.llamaindex.ai'],
    ['unrecognized', false, undefined],
  ] as const)('guards the configured region %s', (region, enabled, baseUrl) => {
    jest.replaceProperty(process, 'env', {
      BANK_STATEMENT_OCR_ENABLED: 'true',
      LLAMA_CLOUD_API_KEY: 'test-only',
      LLAMA_CLOUD_REGION: region,
    });
    const settings = statementConfig();
    expect(settings.enabled).toBe(enabled);
    if (enabled) expect(settings.baseUrl).toBe(baseUrl);
    else expect(settings.apiKey).toBeUndefined();
  });

  /** Simulate the file upload followed by creation of a single extraction job. */
  function acceptUpload(): void {
    fetchMock
      .mockResolvedValueOnce(Response.json({ id: 'dfl-1' }))
      .mockResolvedValueOnce(Response.json({ id: 'ejb-2', status: 'PENDING' }));
  }

  /** Compare paths independently from provider query options. */
  function requestPaths(): string[] {
    return fetchMock.mock.calls.map(
      /** Read the URL path and method sent for each request. */
      ([url, init]) =>
        (init?.method ?? 'GET') + ' ' + new URL(String(url)).pathname,
    );
  }

  /** Simulate a durable scan that records provider IDs between requests. */
  function scanLifecycle() {
    return {
      onFile: jest.fn<Promise<void>, [string]>().mockResolvedValue(undefined),
      onJob: jest.fn<Promise<void>, [string]>().mockResolvedValue(undefined),
      isCancelled: jest.fn<Promise<boolean>, []>().mockResolvedValue(false),
    };
  }

  /** Preserve provider resources for the worker until the draft is committed. */
  it('saves raw IDs before the next request and leaves the results available', async () => {
    const lifecycle = scanLifecycle();
    acceptUpload();
    fetchMock.mockResolvedValueOnce(
      Response.json({ status: 'COMPLETED', extract_result: statement }),
    );
    const result = await new LlamaExtractProvider(config).extract(
      file,
      undefined,
      lifecycle,
    );
    expect(result.statement).toEqual(statement);
    expect(lifecycle.onFile).toHaveBeenCalledWith('dfl-1');
    expect(lifecycle.onJob).toHaveBeenCalledWith('ejb-2');
    expect(lifecycle.onFile.mock.invocationCallOrder[0]).toBeLessThan(
      fetchMock.mock.invocationCallOrder[1],
    );
    expect(lifecycle.onJob.mock.invocationCallOrder[0]).toBeLessThan(
      fetchMock.mock.invocationCallOrder[2],
    );
    expect(requestPaths()).toEqual([
      'POST /api/v1/beta/files',
      'POST /api/v2/extract',
      'GET /api/v2/extract/ejb-2',
    ]);
  });

  /** Recover the latest successful step after the worker restarts. */
  it('submits an existing upload once and resumes its job after a failed poll', async () => {
    const provider = new LlamaExtractProvider(config);
    const lifecycle = { ...scanLifecycle(), fileId: 'dfl-1' };
    fetchMock
      .mockResolvedValueOnce(Response.json({ id: 'ejb-2' }))
      .mockRejectedValueOnce(new Error('Network failure'))
      .mockResolvedValueOnce(
        Response.json({ status: 'COMPLETED', extract_result: statement }),
      );
    await expect(
      provider.extract(file, undefined, lifecycle),
    ).rejects.toBeInstanceOf(BadGatewayException);
    await provider.extract(file, undefined, { ...lifecycle, jobId: 'ejb-2' });
    expect(lifecycle.onFile).not.toHaveBeenCalled();
    expect(lifecycle.onJob).toHaveBeenCalledTimes(1);
    expect(requestPaths()).toEqual([
      'POST /api/v2/extract',
      'GET /api/v2/extract/ejb-2',
      'GET /api/v2/extract/ejb-2',
    ]);
  });

  /** Stop before a paid extraction if a draft is discarded during upload. */
  it('checks cancellation between uploading and submitting', async () => {
    const lifecycle = scanLifecycle();
    lifecycle.isCancelled.mockResolvedValueOnce(false).mockResolvedValue(true);
    acceptUpload();
    await expect(
      new LlamaExtractProvider(config).extract(file, undefined, lifecycle),
    ).rejects.toBeInstanceOf(BadGatewayException);
    expect(lifecycle.onFile).toHaveBeenCalledWith('dfl-1');
    expect(requestPaths()).toEqual(['POST /api/v1/beta/files']);
  });

  /** Keep the saved job available for worker cleanup when polling stops. */
  it('checks cancellation before each poll on a resumed job', async () => {
    jest.spyOn(timers, 'setTimeout').mockResolvedValueOnce(undefined);
    const lifecycle = { ...scanLifecycle(), jobId: 'ejb-2' };
    lifecycle.isCancelled.mockResolvedValueOnce(false).mockResolvedValue(true);
    fetchMock.mockResolvedValueOnce(Response.json({ status: 'RUNNING' }));
    await expect(
      new LlamaExtractProvider(config).extract(file, undefined, lifecycle),
    ).rejects.toBeInstanceOf(BadGatewayException);
    expect(requestPaths()).toEqual(['GET /api/v2/extract/ejb-2']);
    expect(lifecycle.isCancelled).toHaveBeenCalledTimes(2);
  });

  /** Delete only newly created resources whose IDs the worker failed to save. */
  it.each(['onFile', 'onJob'] as const)(
    'releases the unrecorded resource when %s fails',
    async (callback) => {
      const lifecycle = scanLifecycle();
      lifecycle[callback].mockRejectedValue(new Error('private'));
      acceptUpload();
      fetchMock.mockResolvedValue(new Response(null, { status: 204 }));
      await expect(
        new LlamaExtractProvider(config).extract(file, undefined, lifecycle),
      ).rejects.toThrow('Bank statement extraction failed');
      expect(requestPaths()).toEqual(
        callback === 'onFile'
          ? ['POST /api/v1/beta/files', 'DELETE /api/v1/beta/files/dfl-1']
          : [
              'POST /api/v1/beta/files',
              'POST /api/v2/extract',
              'POST /api/v2/extract/ejb-2/cancel',
              'DELETE /api/v2/extract/ejb-2',
            ],
      );
    },
  );

  /** Reject path fragments from persisted IDs before using credentials. */
  it.each([{ jobId: '../other' }, { fileId: 'file?project_id=other' }])(
    'rejects invalid saved IDs %j',
    async (ids) => {
      await expect(
        new LlamaExtractProvider(config).extract(file, undefined, {
          ...scanLifecycle(),
          ...ids,
        }),
      ).rejects.toBeInstanceOf(BadGatewayException);
      expect(fetchMock).not.toHaveBeenCalled();
    },
  );

  /** Let retries succeed when earlier cleanup removed one or both resources. */
  it('reports success after failed cancellation when deletions succeed or return 404', async () => {
    jest.spyOn(Logger.prototype, 'warn').mockImplementation(jest.fn());
    fetchMock
      .mockResolvedValueOnce(new Response(null, { status: 409 }))
      .mockResolvedValueOnce(new Response(null, { status: 204 }))
      .mockResolvedValueOnce(new Response(null, { status: 404 }));
    await expect(
      new LlamaExtractProvider(config).release('dfl-1', 'ejb-2', true),
    ).resolves.toBe(true);
    expect(requestPaths()).toEqual([
      'POST /api/v2/extract/ejb-2/cancel',
      'DELETE /api/v2/extract/ejb-2',
      'DELETE /api/v1/beta/files/dfl-1',
    ]);
  });

  /** Retain a cleanup retry even when a separate resource was removed. */
  it('tries both deletions and redacts failed requests', async () => {
    const warn = jest
      .spyOn(Logger.prototype, 'warn')
      .mockImplementation(jest.fn());
    fetchMock
      .mockRejectedValueOnce(new Error('private'))
      .mockResolvedValueOnce(new Response(null, { status: 204 }));
    const provider = new LlamaExtractProvider(config);
    await expect(provider.release('dfl-1', 'ejb-2')).resolves.toBe(false);
    expect(requestPaths()).toEqual([
      'DELETE /api/v2/extract/ejb-2',
      'DELETE /api/v1/beta/files/dfl-1',
    ]);
    expect(warn).toHaveBeenCalled();
    expect(JSON.stringify(warn.mock.calls)).not.toMatch(/private|ejb-2|dfl-1/);
  });

  /** Never use invalid IDs as provider routes during cleanup. */
  it('avoids upstream calls for invalid or absent cleanup IDs', async () => {
    const provider = new LlamaExtractProvider(config);
    await expect(provider.release('../file', '/job', true)).resolves.toBe(
      false,
    );
    await expect(provider.release(null, null)).resolves.toBe(true);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  /** Finish outstanding deletions even after the administrator disables new scans. */
  it('allows cleanup with valid credentials when scanning is disabled', async () => {
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }));
    const provider = new LlamaExtractProvider({ ...config, enabled: false });
    await expect(provider.release('dfl-1', null)).resolves.toBe(true);
    const noKey = new LlamaExtractProvider({ ...config, apiKey: undefined });
    await expect(noKey.release('dfl-1', null)).resolves.toBe(false);
    expect(requestPaths()).toEqual(['DELETE /api/v1/beta/files/dfl-1']);
  });

  /** Verify one real multipart payload, the extraction schema, result and cleanup. */
  it('submits the original columns and reads charges and source metadata', async () => {
    acceptUpload();
    fetchMock
      .mockResolvedValueOnce(
        Response.json({
          status: 'COMPLETED',
          extract_result: statement,
          usage: { credits: 9, parse_credits: 3, extract_credits: 6 },
          extract_metadata: {
            field_metadata: {
              document_metadata: {
                transactions: [
                  {
                    date: { confidence: 0.9, citation: [{ page: 2 }] },
                    credit: { confidence: 0.8, citation: [{ page: 2 }] },
                  },
                ],
              },
            },
          },
        }),
      )
      .mockResolvedValue(new Response(null, { status: 204 }));

    const result = await new LlamaExtractProvider(config).extract(file);
    expect(result).toMatchObject({
      statement,
      usage: { credits: 9, parseCredits: 3, extractCredits: 6 },
      sources: [{ pageNumber: 2, confidence: 0.8 }],
    });
    const [, upload] = fetchMock.mock.calls[0];
    const body = upload.body as FormData;
    expect(body.get('purpose')).toBe('extract');
    expect(await (body.get('file') as File).text()).toBe('statement bytes');
    const job = JSON.parse(String(fetchMock.mock.calls[1][1].body));
    expect(job).toMatchObject({
      file_input: 'dfl-1',
      configuration: {
        cite_sources: true,
        confidence_scores: true,
        data_schema: {
          properties: {
            statementStartDate: {
              description: expect.stringMatching(/headers and footers/i),
            },
            statementEndDate: {
              description: expect.stringMatching(/headers and footers/i),
            },
            transactions: {
              type: 'array',
              items: {
                properties: {
                  date: { description: expect.stringMatching(/missing year/i) },
                },
              },
            },
          },
        },
      },
    });
    expect(
      Object.keys(
        job.configuration.data_schema.properties.transactions.items.properties,
      ),
    ).toEqual(
      expect.arrayContaining([
        'date',
        'description',
        'deposit',
        'withdrawal',
        'credit',
        'debit',
        'amount',
        'balance',
      ]),
    );
    for (const [url, init] of fetchMock.mock.calls) {
      expect(new URL(String(url)).origin).toBe(config.baseUrl);
      expect(new URL(String(url)).searchParams.get('project_id')).toBe(
        config.projectId,
      );
      expect(new Headers(init.headers).get('authorization')).toBe(
        'Bearer test-only',
      );
    }
    expect(requestPaths()).toEqual([
      'POST /api/v1/beta/files',
      'POST /api/v2/extract',
      'GET /api/v2/extract/ejb-2',
      'DELETE /api/v2/extract/ejb-2',
      'DELETE /api/v1/beta/files/dfl-1',
    ]);
  });

  /** Missing credentials must prevent all upstream calls. */
  it('fails closed when disabled', async () => {
    await expect(
      new LlamaExtractProvider({ ...config, enabled: false }).extract(file),
    ).rejects.toBeInstanceOf(ServiceUnavailableException);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  /** Optional evidence and unbilled credits must remain unknown rather than zero. */
  it('preserves rows when metadata and billing details are absent', async () => {
    acceptUpload();
    fetchMock
      .mockResolvedValueOnce(
        Response.json({ status: 'COMPLETED', extract_result: statement }),
      )
      .mockResolvedValue(new Response(null, { status: 204 }));
    const result = await new LlamaExtractProvider(config).extract(file);
    expect(result).toEqual({
      statement,
      sources: [{ pageNumber: null, confidence: null }],
      usage: null,
    });
  });

  /** Credential and quota failures should not reveal the provider's response. */
  it.each([401, 403, 429])(
    'reports upstream %s as unavailable',
    async (status) => {
      fetchMock.mockResolvedValueOnce(new Response('private', { status }));
      await expect(
        new LlamaExtractProvider(config).extract(file),
      ).rejects.toBeInstanceOf(ServiceUnavailableException);
      expect(fetchMock).toHaveBeenCalledTimes(1);
    },
  );

  /** Never expose private provider errors or trust invalid output. */
  it.each([
    { status: 'FAILED', error_message: 'private' },
    { status: 'CANCELLED' },
    {
      status: 'COMPLETED',
      extract_result: { ...statement, transactions: [{ amount: 3 }] },
    },
  ])('rejects unusable results and deletes uploaded data', async (payload) => {
    acceptUpload();
    fetchMock
      .mockResolvedValueOnce(Response.json(payload))
      .mockResolvedValue(new Response(null, { status: 204 }));
    await expect(
      new LlamaExtractProvider(config).extract(file),
    ).rejects.toBeInstanceOf(BadGatewayException);
    expect(requestPaths().slice(-2)).toEqual([
      'DELETE /api/v2/extract/ejb-2',
      'DELETE /api/v1/beta/files/dfl-1',
    ]);
  });

  /** A failed job submission must still release the uploaded file. */
  it('redacts upstream HTTP errors and cleans up a partial submission', async () => {
    fetchMock
      .mockResolvedValueOnce(Response.json({ id: 'dfl-1' }))
      .mockResolvedValueOnce(new Response('private', { status: 500 }))
      .mockResolvedValueOnce(new Response(null, { status: 204 }));
    await expect(
      new LlamaExtractProvider(config).extract(file),
    ).rejects.toThrow('Bank statement extraction failed');
    expect(requestPaths().at(-1)).toBe('DELETE /api/v1/beta/files/dfl-1');
  });

  /** A deadline must stop the job and use fresh signals for cleanup. */
  it('cancels outstanding work when polling times out', async () => {
    acceptUpload();
    fetchMock
      .mockResolvedValueOnce(Response.json({ status: 'PENDING' }))
      .mockResolvedValue(new Response(null, { status: 204 }));
    await expect(
      new LlamaExtractProvider({ ...config, timeoutMs: 50 }).extract(file),
    ).rejects.toBeInstanceOf(GatewayTimeoutException);
    expect(requestPaths().slice(-3)).toEqual([
      'POST /api/v2/extract/ejb-2/cancel',
      'DELETE /api/v2/extract/ejb-2',
      'DELETE /api/v1/beta/files/dfl-1',
    ]);
  });
});
