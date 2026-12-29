import {
  CanActivate,
  ForbiddenException,
  Inject,
  Injectable,
} from '@nestjs/common';
import { ClsService } from 'nestjs-cls';
import { UserTenant } from '@/modules/System/models/UserTenant.model';
import { TenancyContext } from '@/modules/Tenancy/TenancyContext.service';

@Injectable()
export class UserActivationGuard implements CanActivate {
  constructor(
    private readonly clsService: ClsService,
    private readonly tenancyContext: TenancyContext,
    @Inject(UserTenant.name)
    private readonly userTenantModel: typeof UserTenant,
  ) {}

  async canActivate(): Promise<boolean> {
    const userId = this.clsService.get<number>('userId');
    const tenant = await this.tenancyContext.getTenant();

    if (!userId || !tenant) {
      return false;
    }

    const membership = await this.userTenantModel
      .query()
      .findOne({ userId, tenantId: tenant.id });

    if (membership?.role !== 'owner') {
      throw new ForbiddenException(
        'Only the workspace owner can change a member’s active status.',
      );
    }

    return true;
  }
}
