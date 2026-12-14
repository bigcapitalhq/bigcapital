import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, type TransformFnParams } from 'class-transformer';
import { IsEmail, IsString, Length, Matches, MaxLength } from 'class-validator';

/** Trim text without coercing arrays or objects into valid input. */
function trimText({ value }: TransformFnParams): unknown {
  return typeof value === 'string' ? value.trim() : value;
}

export class EditMailSenderDto {
  @ApiProperty({ example: 'Acme Billing', maxLength: 100 })
  @Transform(trimText)
  @IsString()
  @Length(1, 100)
  @Matches(/^[^<>\p{Cc}]+$/u)
  name: string;
}

export class CreateMailSenderDto extends EditMailSenderDto {
  @ApiProperty({ example: 'billing@example.com', maxLength: 254 })
  @Transform(trimText)
  @IsEmail({ allow_utf8_local_part: false })
  @MaxLength(254)
  @Matches(/^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9.-]+$/)
  email: string;
}

export class VerifyMailSenderDto {
  @ApiProperty({ example: '012345', pattern: '^[0-9]{6}$' })
  @IsString()
  @Matches(/^[0-9]{6}$/)
  code: string;
}

export class MailDnsRecordDto {
  @ApiProperty({ example: 'DKIM' })
  record: string;

  @ApiProperty({ example: 'resend._domainkey' })
  name: string;

  @ApiProperty({ example: 'TXT' })
  type: string;

  @ApiProperty()
  value: string;

  @ApiProperty()
  ttl: string;

  @ApiPropertyOptional()
  priority?: number;

  @ApiProperty()
  status: string;
}

export class MailSenderDto {
  @ApiProperty()
  id: number;

  @ApiProperty()
  name: string;

  @ApiProperty()
  email: string;

  @ApiProperty()
  primary: boolean;

  @ApiProperty({
    description: 'Whether the mailbox verification code was confirmed.',
  })
  verified: boolean;
}

export class MailDomainDto {
  @ApiProperty()
  id: number;

  @ApiProperty()
  name: string;

  @ApiProperty({ description: 'Only verified domains can send mail.' })
  status: string;

  @ApiProperty({ type: [MailDnsRecordDto] })
  records: MailDnsRecordDto[];

  @ApiProperty({ type: [MailSenderDto] })
  senders: MailSenderDto[];
}

export class MailSenderSettingsDto {
  @ApiProperty()
  enabled: boolean;

  @ApiProperty()
  fallbackEmail: string;

  @ApiProperty({ type: [MailDomainDto] })
  domains: MailDomainDto[];
}
