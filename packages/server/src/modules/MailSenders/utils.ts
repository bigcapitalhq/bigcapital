import { BadGatewayException } from '@nestjs/common';
import type { TransformFnParams } from 'class-transformer';
import type { MailDnsRecordDto } from './MailSenders.dto';

/** Trim text without coercing arrays or objects into valid input. */
export function trimText({ value }: TransformFnParams): unknown {
  return typeof value === 'string' ? value.trim() : value;
}

/** Reject malformed records and keep only public DNS fields. */
export function publicRecord(entry: MailDnsRecordDto): MailDnsRecordDto {
  if (
    !entry ||
    typeof entry.name !== 'string' ||
    typeof entry.value !== 'string' ||
    typeof entry.type !== 'string' ||
    typeof entry.record !== 'string' ||
    typeof entry.status !== 'string' ||
    typeof entry.ttl !== 'string' ||
    (entry.priority != null && !Number.isInteger(entry.priority))
  ) {
    throw new BadGatewayException('Resend returned an unexpected DNS record.');
  }
  const { record, name, type, value, ttl, priority, status } = entry;
  return {
    record,
    name,
    type,
    value,
    ttl,
    status,
    ...(priority != null && { priority }),
  };
}
