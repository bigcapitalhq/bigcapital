import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import { Profile, Strategy } from 'passport-google-oauth20';
import { AuthGoogleSigninService } from '../commands/AuthGoogleSignin.service';
import { WebAuthnService } from '../two-factor/WebAuthn.service';
import {
  GOOGLE_OAUTH_REAUTH_COOKIE,
  GoogleOAuthStateStore,
  readRawCookie,
} from './GoogleOAuthState.store';

@Injectable()
export class GoogleStrategy extends PassportStrategy(Strategy, 'google') {
  constructor(
    configService: ConfigService,
    stateStore: GoogleOAuthStateStore,
    private readonly authGoogleSigninService: AuthGoogleSigninService,
    private readonly webAuthnService: WebAuthnService,
  ) {
    super({
      // The strategy is always registered so the application can boot with
      // Google sign-in disabled. The route guard prevents its use in that case.
      clientID: configService.get<string>('google.clientId') || 'disabled',
      clientSecret:
        configService.get<string>('google.clientSecret') || 'disabled',
      callbackURL: configService.get<string>('google.callbackUrl'),
      scope: ['openid', 'email', 'profile'],
      state: true,
      store: stateStore,
      passReqToCallback: true,
    } as any);
  }

  public async validate(
    req: any,
    _accessToken: string,
    _refreshToken: string,
    profile: Profile,
  ) {
    // Reauthentication callbacks verify the returned Google profile against
    // the pending user before invoking the normal sign-in/sign-up flow so
    // selecting an unrelated or unregistered Google account never creates a
    // new user/workspace or queues signup emails.
    const reauthPendingToken = readRawCookie(req, GOOGLE_OAUTH_REAUTH_COOKIE);
    if (reauthPendingToken) {
      const verified = await this.webAuthnService.verifyGoogleReauthProfile(
        reauthPendingToken,
        profile,
      );
      if (!verified) {
        throw new UnauthorizedException({
          message: 'Google account mismatch.',
          errors: [{ type: 'GOOGLE_REAUTH_MISMATCH' }],
        });
      }
      req.googleReauthProofToken = verified.proofToken;
      return verified.user;
    }

    return this.authGoogleSigninService.validateGoogleProfile(profile);
  }
}
