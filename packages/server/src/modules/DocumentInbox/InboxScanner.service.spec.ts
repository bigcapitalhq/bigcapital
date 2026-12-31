import { createServer, type AddressInfo } from 'node:net';
import { PDFDocument } from 'pdf-lib';
import * as sharp from 'sharp';
import { InboxScanner, supportedFile } from './InboxScanner.service';

/** Exercise the real streaming client with a local, deterministic clamd protocol peer. */
describe('Document inbox scanner', () => {
  let response: string;
  let received: Buffer;
  let scanner: InboxScanner;
  let png: Buffer;

  const server = createServer(
    /** Decode clamd's chunk framing before replying, including split TCP packets. */
    (socket) => {
      let input = Buffer.alloc(0);
      socket.on(
        'data',
        /** Return a verdict only after the caller has sent the complete body. */
        (part) => {
          input = Buffer.concat([input, part]);
          if (
            input.length < 10 ||
            input.subarray(0, 10).toString() !== 'zINSTREAM\0'
          )
            return;
          let offset = 10;
          const chunks: Buffer[] = [];
          while (offset + 4 <= input.length) {
            const length = input.readUInt32BE(offset);
            offset += 4;
            if (!length) {
              received = Buffer.concat(chunks);
              socket.end(response);
              return;
            }
            if (offset + length > input.length) return;
            chunks.push(input.subarray(offset, offset + length));
            offset += length;
          }
        },
      );
    },
  );

  /** Bind a loopback-only ephemeral port and create an authentic test image. */
  beforeAll(async () => {
    await new Promise<void>(
      /** Wait until the local scanner fixture is ready. */
      (resolve) => server.listen(0, '127.0.0.1', resolve),
    );
    scanner = new InboxScanner({
      scannerHost: '127.0.0.1',
      scannerPort: (server.address() as AddressInfo).port,
      enabled: true,
      configured: true,
      allowAutomatic: true,
      secret: '',
      apiKey: '',
      domain: 'test.example.org',
    });
    png = await sharp({
      create: { width: 2, height: 2, channels: 3, background: 'white' },
    })
      .png()
      .toBuffer();
  });

  /** Release the temporary local listener. */
  afterAll(() => {
    server.close();
  });

  /** Check file extension, MIME type and bytes independently. */
  it('accepts readable documents and rejects misleading names or malformed bytes', async () => {
    response = 'stream: OK\0';
    expect(supportedFile('invoice.PDF', 'application/pdf')).toBe(true);
    expect(supportedFile('invoice.pdf.exe', 'application/pdf')).toBe(false);
    expect(supportedFile('invoice.svg', 'image/svg+xml')).toBe(false);
    expect(await scanner.inspect(png, 'image/png')).toBeNull();
    expect(received).toEqual(png);
    expect(await scanner.inspect(png, 'image/jpeg')).toBe('unsupported');
    expect(
      await scanner.inspect(Buffer.from('not a PDF'), 'application/pdf'),
    ).toBe('unsupported');
    const pdf = await PDFDocument.create();
    pdf.addPage();
    expect(
      await scanner.inspect(Buffer.from(await pdf.save()), 'application/pdf'),
    ).toBeNull();
    expect(await scanner.inspect(Buffer.alloc(0), 'image/png')).toBe('empty');
  });

  /** Block infected content and leave scanner errors retryable without ever accepting the bytes. */
  it('requires a complete clean verdict for every upload', async () => {
    response = 'stream: Test-Signature FOUND\0';
    const payload = Buffer.alloc(140000, 100);
    expect(await scanner.inspect(payload, 'image/png')).toBe('unsafe');
    expect(received.equals(payload)).toBe(true);
    for (const reply of ['stream: OK', 'stream: Scan error ERROR\0', '']) {
      response = reply;
      await expect(scanner.inspect(png, 'image/png')).rejects.toThrow(
        'scanner unavailable',
      );
    }
  });
});
