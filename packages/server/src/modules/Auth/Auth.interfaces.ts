import { ModelObject } from 'objection';
import { SystemUser } from '../System/models/SystemUser';
import { TenantModel } from '../System/models/TenantModel';
import { AuthSignupDto } from './dtos/AuthSignup.dto';

export interface JwtPayload {
  /** The authenticated user's id. */
  sub: string;
  iss?: string;
  aud?: string;
  iat: number;
  exp: number;
}

export interface IAuthSigningInEventPayload {
  email: string;
  password: string;
  user: ModelObject<SystemUser>;
}

export type AuthSigninMethod =
  | 'password'
  | 'two_factor'
  | 'two_factor_setup'
  | 'mfa'
  | 'mfa_setup'
  | 'passkey'
  | 'google';

export interface IAuthSignedInEventPayload {
  user: SystemUser;
  tenant: TenantModel;
  method: AuthSigninMethod;
}

export interface IAuthSigningUpEventPayload {
  signupDTO: AuthSignupDto;
}

export interface IAuthSignedUpEventPayload {
  signupDTO: AuthSignupDto;
  tenant: TenantModel;
  user: SystemUser;
}

export interface IAuthSignInPOJO {
  user: ModelObject<SystemUser>;
  token: string;
  tenant: ModelObject<TenantModel>;
}

export interface IAuthResetedPasswordEventPayload {
  user: SystemUser;
  token: string;
  password: string;
}

export interface IAuthSendingResetPassword {
  user: SystemUser;
  token: string;
}

export interface IAuthSendedResetPassword {
  user: SystemUser;
  token: string;
}

export interface IAuthGetMetaPOJO {
  signupDisabled: boolean;
  googleEnabled: boolean;
}

export interface IAuthSignUpVerifingEventPayload {
  email: string;
  verifyToken: string;
  userId: number;
}

export interface IAuthSignUpVerifiedEventPayload {
  email: string;
  verifyToken: string;
  userId: number;
  user: SystemUser;
}

export interface ISignUpConfigmResendedEventPayload {
  user: SystemUser;
}
