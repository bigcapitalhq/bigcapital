import { ApiProperty } from '@nestjs/swagger';
import {
  IsBoolean,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';

export class WebAuthnCredentialResponseDto {
  @ApiProperty({ description: 'Credential record ID.' })
  id: number;

  @ApiProperty({ description: 'User-chosen label for this key or passkey.' })
  name: string;

  @ApiProperty({
    description: 'Authenticator device type (singleDevice or multiDevice).',
    nullable: true,
  })
  deviceType: string | null;

  @ApiProperty({
    description: 'Whether the credential is backed up (synced passkey).',
  })
  backedUp: boolean;

  @ApiProperty({
    description:
      'Supported authenticator transports (usb, nfc, internal, hybrid).',
    type: [String],
  })
  transports: string[];

  @ApiProperty({
    description: 'When this key was last used to authenticate.',
    nullable: true,
  })
  lastUsedAt: Date | null;

  @ApiProperty({ description: 'When this key was registered.' })
  createdAt: Date;
}

export class WebAuthnListResponseDto {
  @ApiProperty({ type: [WebAuthnCredentialResponseDto] })
  credentials: WebAuthnCredentialResponseDto[];

  @ApiProperty({ description: 'Unused shared recovery codes remaining.' })
  recoveryCodesRemaining: number;

  @ApiProperty({
    description:
      'Whether the signed-in account has a local password configured.',
  })
  hasPassword: boolean;

  @ApiProperty({
    description:
      'Whether an authenticator app (TOTP) is currently enabled for this account.',
  })
  totpEnabled: boolean;

  @ApiProperty({
    description:
      'Whether fresh Google reauthentication is available for this account.',
  })
  googleReauthAvailable: boolean;
}

export class WebAuthnGoogleReauthStartResponseDto {
  @ApiProperty({
    description:
      'URL to navigate the browser to for fresh account-bound Google reauthentication.',
  })
  redirectUrl: string;
}

export class WebAuthnRegisterStartDto {
  @ApiProperty({
    description:
      'Current account password (required when the account has a password).',
    required: false,
  })
  @IsOptional()
  @IsString()
  @MaxLength(128)
  password?: string;

  @ApiProperty({
    description:
      'Fresh single-use Google reauthentication proof token (required for first passkey enrollment on passwordless Google-only accounts).',
    required: false,
  })
  @IsOptional()
  @IsString()
  @MaxLength(128)
  googleReauthToken?: string;

  @ApiProperty({
    description:
      'Current 6-digit TOTP authenticator code (accepted when TOTP is enabled and MFA is already enrolled).',
    required: false,
  })
  @IsOptional()
  @IsString()
  @MaxLength(32)
  code?: string;

  @ApiProperty({
    description:
      'An unused recovery code (accepted as a step-up alternative when MFA is already enrolled, e.g. replacing a lost key).',
    required: false,
  })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  recoveryCode?: string;

  @ApiProperty({
    description:
      'Challenge token returned by /register/reauth/start when confirming with an existing security key or passkey.',
    required: false,
  })
  @IsOptional()
  @IsString()
  @MaxLength(128)
  reauthChallengeToken?: string;

  @ApiProperty({
    description:
      'JSON-serialized AuthenticationResponseJSON from startAuthentication() for an existing security key or passkey.',
    required: false,
  })
  @IsOptional()
  @IsString()
  @MaxLength(32768)
  reauthCredentialJson?: string;
}

export class WebAuthnOptionsResponseDto {
  @ApiProperty({
    description: 'Single-use challenge token to echo back during confirmation.',
  })
  challengeToken: string;

  @ApiProperty({
    description:
      'JSON-serialized WebAuthn PublicKeyCredentialCreationOptions or RequestOptions.',
  })
  optionsJson: string;
}

export class WebAuthnRegisterConfirmDto {
  @ApiProperty({
    description: 'Challenge token returned by /register/start.',
  })
  @IsString()
  @IsNotEmpty()
  @MaxLength(128)
  challengeToken: string;

  @ApiProperty({
    description: 'Friendly name for the security key or passkey.',
    example: 'YubiKey 5C',
  })
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  name: string;

  @ApiProperty({
    description:
      'JSON-serialized RegistrationResponseJSON from startRegistration().',
  })
  @IsString()
  @IsNotEmpty()
  @MaxLength(32768)
  credentialJson: string;
}

export class WebAuthnRegisterConfirmResponseDto {
  @ApiProperty({ type: WebAuthnCredentialResponseDto })
  credential: WebAuthnCredentialResponseDto;

  @ApiProperty({
    description:
      'Single-use recovery codes generated if this is the first MFA method enrolled. Shown once.',
    type: [String],
    required: false,
  })
  recoveryCodes?: string[];
}

export class WebAuthnRenameDto {
  @ApiProperty({
    description: 'New friendly name for the security key or passkey.',
    example: 'Work MacBook Touch ID',
  })
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  name: string;
}

export class WebAuthnDeleteDto {
  @ApiProperty({
    description:
      'Current account password for confirmation (required when the account has a password).',
    required: false,
  })
  @IsOptional()
  @IsString()
  @MaxLength(128)
  password?: string;

  @ApiProperty({
    description:
      'Challenge token returned by /:id/delete/start when confirming with an enrolled security key or passkey.',
    required: false,
  })
  @IsOptional()
  @IsString()
  @MaxLength(128)
  challengeToken?: string;

  @ApiProperty({
    description:
      'JSON-serialized AuthenticationResponseJSON from startAuthentication() for an enrolled security key or passkey.',
    required: false,
  })
  @IsOptional()
  @IsString()
  @MaxLength(32768)
  credentialJson?: string;

  @ApiProperty({
    description:
      'Current 6-digit TOTP authenticator code (accepted when TOTP is enabled).',
    required: false,
  })
  @IsOptional()
  @IsString()
  @MaxLength(32)
  code?: string;

  @ApiProperty({
    description:
      'An unused recovery code (accepted as a second-factor alternative when removing a key).',
    required: false,
  })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  recoveryCode?: string;
}

export class WebAuthnRecoveryCodesConfirmDto {
  @ApiProperty({
    description:
      'Current account password for confirmation (required when the account has a password).',
    required: false,
  })
  @IsOptional()
  @IsString()
  @MaxLength(128)
  password?: string;

  @ApiProperty({
    description: 'Challenge token returned by /recovery-codes/start.',
  })
  @IsString()
  @IsNotEmpty()
  @MaxLength(128)
  challengeToken: string;

  @ApiProperty({
    description:
      'JSON-serialized AuthenticationResponseJSON from startAuthentication().',
  })
  @IsString()
  @IsNotEmpty()
  @MaxLength(32768)
  credentialJson: string;
}

export class PasskeySigninOptionsDto {
  @ApiProperty({
    description: 'Whether to issue a longer-lived session token.',
    required: false,
  })
  @IsOptional()
  @IsBoolean()
  rememberMe?: boolean;
}

export class PasskeySigninVerifyDto {
  @ApiProperty({
    description:
      'Challenge token returned by POST /auth/signin/passkey/options.',
  })
  @IsString()
  @IsNotEmpty()
  @MaxLength(128)
  challengeToken: string;

  @ApiProperty({
    description:
      'JSON-serialized AuthenticationResponseJSON from startAuthentication().',
  })
  @IsString()
  @IsNotEmpty()
  @MaxLength(32768)
  credentialJson: string;
}
