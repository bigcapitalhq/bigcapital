import { createConnection } from 'node:net';
import { Inject, Injectable } from '@nestjs/common';
import { PDFDocument } from 'pdf-lib';
import * as sharp from 'sharp';
import { inboxConfig, type InboxConfig } from './DocumentInbox.config';
import type { InboxReason } from './models/InboxFile';

/** Require the name and declared media type to agree before downloading any attachment. */
export function supportedFile(fileName: string, mimeType: string): boolean {
  if (mimeType === 'application/pdf') return /\.pdf$/i.test(fileName);
  if (mimeType === 'image/png') return /\.png$/i.test(fileName);
  if (mimeType === 'image/jpeg') return /\.jpe?g$/i.test(fileName);
  return false;
}

@Injectable()
export class InboxScanner {
  /** Use a private ClamAV daemon without writing untrusted files to the local disk. */
  constructor(@Inject(inboxConfig.KEY) private readonly config: InboxConfig) {}

  /** Block infected or malformed documents and propagate scanner outages to the retry queue. */
  async inspect(bytes: Buffer, mimeType: string): Promise<InboxReason | null> {
    if (!bytes.length) return 'empty';
    if (!(await this.clean(bytes))) return 'unsafe';
    try {
      if (mimeType === 'application/pdf') {
        if (bytes.subarray(0, 5).toString() !== '%PDF-') return 'unsupported';
        const pdf = await PDFDocument.load(bytes, {
          updateMetadata: false,
          throwOnInvalidObject: true,
        });
        return pdf.getPageCount() > 0 ? null : 'unsupported';
      }
      const image = sharp(bytes, {
        limitInputPixels: 40_000_000,
        failOn: 'error',
      });
      const meta = await image.metadata();
      if (
        'image/' + meta.format !== mimeType ||
        !['png', 'jpeg'].includes(meta.format)
      )
        return 'unsupported';
      await image.resize(1, 1).toBuffer();
      return null;
    } catch {
      return 'unsupported';
    }
  }

  /** Send clamd's INSTREAM length-prefixed chunks and accept only an explicit clean verdict. */
  private clean(bytes: Buffer): Promise<boolean> {
    return new Promise(
      /** Fail closed on socket errors, incomplete replies and clamd limits. */
      (resolve, reject) => {
        const socket = createConnection({
          host: this.config.scannerHost,
          port: this.config.scannerPort,
        });
        let reply = '';
        /** Prevent a hung or unavailable scanner from exposing a document. */
        function fail() {
          socket.destroy();
          reject(new Error('Attachment scanner unavailable.'));
        }
        socket.setTimeout(30000, fail);
        socket.once('error', fail);
        socket.once('end', fail);
        socket.once(
          'connect',
          /** Frame the in-memory buffer in 64 KiB chunks and send a zero-length terminator. */
          () => {
            socket.write('zINSTREAM\0');
            for (let offset = 0; offset < bytes.length; offset += 65536) {
              const chunk = bytes.subarray(offset, offset + 65536);
              const length = Buffer.alloc(4);
              length.writeUInt32BE(chunk.length);
              socket.write(length);
              socket.write(chunk);
            }
            socket.write(Buffer.alloc(4));
          },
        );
        socket.on(
          'data',
          /** Interpret a complete null-terminated reply without logging signature details. */
          (chunk: Buffer) => {
            reply += chunk.toString();
            if (reply.length > 1024) return fail();
            if (!reply.includes('\0')) return;
            socket.destroy();
            if (reply === 'stream: OK\0') resolve(true);
            else if (/^stream: .+ FOUND\0$/.test(reply)) resolve(false);
            else fail();
          },
        );
      },
    );
  }
}
