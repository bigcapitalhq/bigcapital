import { ClsService } from 'nestjs-cls';
import { Inject, Injectable, UnauthorizedException } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { JwtService } from '@nestjs/jwt';
import { SystemUser } from '@/modules/System/models/SystemUser';
import { TenantModel } from '@/modules/System/models/TenantModel';
import { UserTenant } from '@/modules/System/models/UserTenant.model';
import { ModelObject } from 'objection';
import { events } from '@/common/events/events';
import {
  AuthSigninMethod,
  IAuthSignedInEventPayload,
  JwtPayload,
} from '../Auth.interfaces';
import { JWT_ISSUER, JWT_AUDIENCE } from '../Auth.constants';
import { InvalidEmailPasswordException } from '../exceptions/InvalidEmailPassword.exception';
import { UserNotFoundException } from '../exceptions/UserNotFound.exception';
import { UserInactiveException } from '../exceptions/UserInactive.exception';
import { NoActiveWorkspaceException } from '../exceptions/NoActiveWorkspace.exception';
import { AuthSigninResponseDto } from '../dtos/AuthSigninResponse.dto';

@Injectable()
export class AuthSigninService {
  constructor(
    @Inject(SystemUser.name)
    private readonly systemUserModel: typeof SystemUser,

    @Inject(TenantModel.name)
    private readonly tenantModel: typeof TenantModel,

    @Inject(UserTenant.name)
    private readonly userTenantModel: typeof UserTenant,

    private readonly jwtService: JwtService,
    private readonly clsService: ClsService,
    private readonly eventEmitter: EventEmitter2,
  ) {}

  /**
   * Validates the given email and password.
   * @param {string} email - Signin email address.
   * @param {string} password - Signin password.
   * @returns {Promise<ModelObject<SystemUser>>}
   */
  async signin(
    email: string,
    password: string,
  ): Promise<ModelObject<SystemUser>> {
    let user: SystemUser;

    try {
      user = await this.systemUserModel
        .query()
        .findOne({ email })
        .throwIfNotFound();
    } catch (_err) {
      throw new InvalidEmailPasswordException(email);
    }
    // Accounts created through Google (or pending invites) may not have a
    // password set yet, in which case password sign-in is not available.
    if (!user.password || !(await user.checkPassword(password))) {
      throw new InvalidEmailPasswordException(email);
    }
    this.assertUserIsActive(user);
    return user;
  }

  /**
   * Verifies the given jwt payload.
   * @param {JwtPayload} payload
   * @returns {Promise<any>}
   */
  async verifyPayload(payload: JwtPayload): Promise<any> {
    if (payload.iss !== JWT_ISSUER || payload.aud !== JWT_AUDIENCE) {
      throw new UnauthorizedException('Invalid token claims.');
    }
    let user: SystemUser;
    try {
      user = await this.systemUserModel
        .query()
        .findOne({ id: Number(payload.sub) })
        .throwIfNotFound();
    } catch (_error) {
      throw new UserNotFoundException(String(payload.sub));
    }
    this.assertUserIsActive(user);
    this.clsService.set('userId', user.id);
    return payload;
  }

  /**
   * Chooses a ready, active membership in order of preference.
   *  1. The user's explicit default workspace (`defaultTenantId`).
   *  2. Their initial/legacy workspace (`tenantId`).
   *  3. Their earliest remaining ready workspace.
   * If none are ready, only the owner can resume setup of an active initial workspace.
   * Returns null when no membership qualifies.
   */
  async resolveSigninTenant(user: SystemUser): Promise<TenantModel | null> {
    const memberships = await this.userTenantModel
      .query()
      .where('userId', user.id)
      .withGraphFetched('tenant')
      .orderBy('id', 'asc');

    let ready: TenantModel | null = null;
    let onboarding: TenantModel | null = null;

    for (const { tenant, role } of memberships) {
      if (tenant?.isReadyForSignin) {
        if (tenant.id === user.defaultTenantId) return tenant;
        if (!ready || tenant.id === user.tenantId) ready = tenant;
      } else if (
        tenant?.isActive &&
        tenant.id === user.tenantId &&
        role === 'owner'
      ) {
        onboarding = tenant;
      }
    }
    return ready ?? onboarding;
  }

  /**
   * Builds the sign-in response of the given user: their workspace and a token.
   * @throws {UnauthorizedException} when the user has no active workspace.
   */
  async issueSigninResponse(
    user: SystemUser,
    rememberMe = false,
    method: AuthSigninMethod = 'password',
  ): Promise<AuthSigninResponseDto> {
    this.assertUserIsActive(user);
    const tenant = await this.resolveSigninTenant(user);

    if (!tenant) {
      throw new NoActiveWorkspaceException();
    }
    // Triggers `onSignIn` event.
    await this.eventEmitter.emitAsync(events.auth.signIn, {
      user,
      tenant,
      method,
    } as IAuthSignedInEventPayload);

    return {
      accessToken: this.signToken(user, rememberMe),
      organizationId: tenant.organizationId,
      tenantId: tenant.id,
      userId: user.id,
    };
  }

  private assertUserIsActive(user: ModelObject<SystemUser>): void {
    if (!user.active) {
      throw new UserInactiveException();
    }
  }

  /**
   *
   * @param {SystemUser} user
   * @param {boolean} rememberMe - Extends the token lifetime when the user opted to stay signed in.
   * @returns {string}
   */
  signToken(user: SystemUser, rememberMe = false): string {
    const payload = {
      sub: String(user.id),
    };
    const expiresIn = rememberMe ? '30d' : '1d';
    return this.jwtService.sign(payload, {
      expiresIn,
      issuer: JWT_ISSUER,
      audience: JWT_AUDIENCE,
    });
  }
}
