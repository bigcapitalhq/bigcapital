import { UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ExecutionContextHost } from '@nestjs/core/helpers/execution-context-host';
import { WorkspacesController } from '@/modules/ee/Workspaces/Workspaces.controller';
import { OrganizationController } from '@/modules/Organization/Organization.controller';
import type { TenancyContext } from '@/modules/Tenancy/TenancyContext.service';
import { AuthController } from '../Auth.controller';
import { AuthedController } from '../Authed.controller';
import { EnsureUserVerifiedGuard } from './EnsureUserVerified.guard';

/** Evaluates verification against the route metadata used by Nest. */
describe('EnsureUserVerifiedGuard', () => {
  const getSystemUser = jest.fn();
  const guard = new EnsureUserVerifiedGuard(
    { getSystemUser } as unknown as TenancyContext,
    new Reflector(),
  );

  it.each([
    [
      OrganizationController,
      OrganizationController.prototype.currentOrganization,
    ],
    [OrganizationController, OrganizationController.prototype.build],
    [WorkspacesController, WorkspacesController.prototype.listWorkspaces],
    [WorkspacesController, WorkspacesController.prototype.createWorkspace],
    [WorkspacesController, WorkspacesController.prototype.setDefaultWorkspace],
    [AuthedController, jest.fn().mockName('unmarkedAccountHandler')],
  ] as const)(
    'requires verification for %p %p',
    /** Checks that access changes when the same account completes verification. */
    async (controller, handler) => {
      const context = new ExecutionContextHost([], controller, handler);
      getSystemUser.mockResolvedValue({ verified: false });
      await expect(guard.canActivate(context)).rejects.toBeInstanceOf(
        UnauthorizedException,
      );

      getSystemUser.mockResolvedValue({ verified: true });
      await expect(guard.canActivate(context)).resolves.toBe(true);
    },
  );

  it.each([
    [AuthedController, AuthedController.prototype.getAuthedAcccount],
    [AuthedController, AuthedController.prototype.resendSignupConfirm],
    [AuthController, AuthController.prototype.signupConfirm],
  ] as const)(
    'allows verification requests before confirmation for %p %p',
    /** Keeps account status, resend and public token confirmation available. */
    async (controller, handler) => {
      const context = new ExecutionContextHost([], controller, handler);
      getSystemUser.mockResolvedValue({ verified: false });
      await expect(guard.canActivate(context)).resolves.toBe(true);
    },
  );
});
