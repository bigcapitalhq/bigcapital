import {
  BadGatewayException,
  BadRequestException,
  ConflictException,
  HttpException,
  HttpStatus,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { MailDnsRecordDto } from './MailSenders.dto';

interface ResendDomain {
  id: string;
  name: string;
  status: string;
  records: MailDnsRecordDto[];
  capabilities?: { sending?: string };
}

/** Reject malformed records and keep only public DNS fields. */
function publicRecord(entry: MailDnsRecordDto): MailDnsRecordDto {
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

@Injectable()
export class ResendDomains {
  /** Reads the shared Resend credential from server configuration. */
  constructor(private readonly config: ConfigService) {}

  /** Indicates whether this installation has a server-side Resend key. */
  get enabled(): boolean {
    return Boolean(this.config.get('mail.resendApiKey'));
  }

  /** Creates a new domain, never adopting a domain already registered on the shared account. */
  async create(name: string): Promise<ResendDomain> {
    const data = await this.request('POST', '', { name });
    return this.parseDomain(data, name);
  }

  /** Starts verification when requested and reads the actual asynchronous result separately. */
  async get(
    id: string,
    name: string,
    verify = false,
  ): Promise<ResendDomain | null> {
    const path = '/' + encodeURIComponent(id);
    if (verify && !(await this.request('POST', path + '/verify'))) {
      return null;
    }
    const data = await this.request('GET', path);
    return data ? this.parseDomain(data, name, id) : null;
  }

  /** Releases this exact provider ID, treating already removed domains as disconnected. */
  async remove(id: string): Promise<void> {
    const result = await this.request('DELETE', '/' + encodeURIComponent(id));
    if (result && (result.id !== id || result.deleted !== true)) {
      throw new BadGatewayException('Resend did not confirm domain removal.');
    }
  }

  /** Rejects mismatched identities and disables sending for receive-only domains. */
  private parseDomain(
    data: ResendDomain,
    name: string,
    id?: string,
  ): ResendDomain {
    if (
      !data?.id ||
      typeof data.id !== 'string' ||
      data.id.length > 64 ||
      (id && id !== data.id) ||
      data.name !== name ||
      typeof data.status !== 'string' ||
      !/^[a-z_]{1,32}$/.test(data.status) ||
      !Array.isArray(data.records)
    ) {
      throw new BadGatewayException('Resend returned an unexpected domain.');
    }
    return {
      id: data.id,
      name,
      status:
        data.capabilities?.sending === 'disabled'
          ? 'sending_disabled'
          : data.status,
      records: data.records.map(publicRecord),
    };
  }

  /** Bounds provider latency and strips upstream details and credentials from errors. */
  private async request(
    method: 'GET' | 'POST' | 'DELETE',
    path: string,
    body?: object,
  ) {
    if (!this.enabled) {
      throw new ServiceUnavailableException(
        'Custom email domains are not configured.',
      );
    }
    try {
      const response = await fetch('https://api.resend.com/domains' + path, {
        method,
        headers: {
          Authorization:
            'Bearer ' + this.config.get<string>('mail.resendApiKey'),
          'Content-Type': 'application/json',
          'User-Agent': 'Bigcapital',
        },
        body: body && JSON.stringify(body),
        signal: AbortSignal.timeout(8000),
        redirect: 'error',
      });
      if (response.status === 404 && path) return null;
      const data = await response.json();
      if (response.ok && data) return data;
      if (response.status === 429) {
        throw new HttpException(
          'Resend is busy. Try again shortly.',
          HttpStatus.TOO_MANY_REQUESTS,
        );
      }
      if (response.status === 401 || response.status === 403) {
        throw new ServiceUnavailableException(
          'Ask your administrator to check the Resend API key and domain permissions.',
        );
      }
      if (
        response.status === 409 ||
        /already (exists|registered|in use)/i.test(data?.message)
      ) {
        throw new ConflictException(
          'This domain is already registered. Use another domain or contact your administrator.',
        );
      }
      if (response.status === 400 || response.status === 422) {
        throw new BadRequestException(
          'Resend could not accept this domain. Check the domain and your account’s domain limit.',
        );
      }
    } catch (error) {
      if (error instanceof HttpException) throw error;
    }
    throw new BadGatewayException('Could not reach Resend. Please try again.');
  }
}
