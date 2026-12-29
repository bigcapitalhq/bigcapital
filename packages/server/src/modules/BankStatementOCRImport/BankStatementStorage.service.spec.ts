import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
} from '@aws-sdk/client-s3';
import { ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { S3_CLIENT } from '@/modules/S3/S3.constants';
import { S3StorageService } from '@/modules/S3/S3Storage.service';
import { BankStatementStorageService } from './BankStatementStorage.service';

const bucket = 'private-test-bucket';
const file = {
  buffer: Buffer.from([0, 127, 255]),
  mimetype: 'application/pdf',
};

/** Exercises the statement adapter and S3 commands without contacting storage. */
describe('BankStatementStorageService', () => {
  const send = jest.fn();
  let storage: BankStatementStorageService;
  let key: string;

  /** Substitutes the SDK client so every command stays local. */
  beforeAll(async () => {
    const fixture = await Test.createTestingModule({
      providers: [
        BankStatementStorageService,
        S3StorageService,
        { provide: S3_CLIENT, useValue: { send } },
        {
          provide: ConfigService,
          useValue: new ConfigService({ s3: { bucket } }),
        },
      ],
    }).compile();
    storage = fixture.get(BankStatementStorageService);
  });

  /** Starts each operation with a new tenant-scoped key. */
  beforeEach(() => {
    send.mockReset();
    key = storage.createKey('org-a');
  });

  /** Verifies that uploads use fresh names in the owning organization's directory. */
  it('creates a unique statement key without a client filename', () => {
    expect(key).toMatch(/^org-a\/bank-statements\/[a-f0-9-]{36}$/);
    expect(storage.createKey('org-a')).not.toBe(key);
    expect(storage.createKey('org-b')).toMatch(/^org-b\/bank-statements\//);
  });

  it.each(['', '../org-b', 'org-a/other'])(
    'rejects an invalid organization ID %j',
    /** Prevents writes under an empty or ambiguous tenant prefix. */
    (id) => {
      expect(
        /** Attempts to name the new document using the invalid tenant. */
        () => storage.createKey(id),
      ).toThrow(ServiceUnavailableException);
    },
  );

  /** Checks the exact upload request to exclude public ACLs and original filenames. */
  it('stores only the bytes and content type in the configured bucket', async () => {
    await storage.upload(key, file);
    expect(send).toHaveBeenCalledTimes(1);
    const [command] = send.mock.calls[0];
    expect(command).toBeInstanceOf(PutObjectCommand);
    expect(command.input).toStrictEqual({
      Bucket: bucket,
      Key: key,
      Body: file.buffer,
      ContentType: file.mimetype,
    });
  });

  /** Confirms that the original binary content is retrieved through the SDK. */
  it('reads the stored document into a buffer', async () => {
    send.mockResolvedValueOnce({
      Body: {
        transformToByteArray: jest
          .fn()
          .mockResolvedValue(new Uint8Array(file.buffer)),
      },
    });
    await expect(storage.read(key)).resolves.toStrictEqual(file.buffer);
    const [command] = send.mock.calls[0];
    expect(command).toBeInstanceOf(GetObjectCommand);
    expect(command.input).toEqual({ Bucket: bucket, Key: key });
  });

  /** Rejects missing document data before processing the statement. */
  it('fails when S3 returns no response body', async () => {
    send.mockResolvedValueOnce({});
    await expect(storage.read(key)).rejects.toThrow(
      ServiceUnavailableException,
    );
  });

  /** Ensures the draft service can retry an unsuccessful single-object deletion. */
  it('propagates a failed deletion and allows the same key to be retried', async () => {
    send.mockRejectedValueOnce(new Error('private S3 details'));
    await expect(storage.remove(key)).rejects.toThrow(
      ServiceUnavailableException,
    );
    await storage.remove(key);
    expect(send).toHaveBeenCalledTimes(2);
    for (const [command] of send.mock.calls) {
      expect(command).toBeInstanceOf(DeleteObjectCommand);
      expect(command.input).toEqual({ Bucket: bucket, Key: key });
    }
  });

  it.each(['upload', 'read', 'remove'] as const)(
    'sanitizes %s errors',
    /** Verifies that SDK error details are never exposed in the exception response. */
    async (operation) => {
      send.mockRejectedValueOnce(new Error('sensitive details ' + key));
      const result =
        operation === 'upload'
          ? storage.upload(key, file)
          : storage[operation](key);
      await expect(result).rejects.toMatchObject({
        message: 'Bank statement storage is unavailable.',
        status: 503,
      });
    },
  );
});
