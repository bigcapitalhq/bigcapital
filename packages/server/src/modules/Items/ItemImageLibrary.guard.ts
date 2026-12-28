import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import type { Ability } from '@casl/ability';
import { ItemAction } from '@/interfaces/Item';
import { AbilitySubject } from '@/modules/Roles/Roles.types';

/** Share the image picker between the create and edit item forms. */
@Injectable()
export class ItemImageLibraryGuard implements CanActivate {
  /**
   * Check the tenant's item permissions before accepting any uploaded bytes.
   */
  canActivate(context: ExecutionContext): boolean {
    const { ability } = context
      .switchToHttp()
      .getRequest<{ ability?: Ability }>();
    if (!ability) return false;
    return (
      ability.can(ItemAction.CREATE, AbilitySubject.Item) ||
      ability.can(ItemAction.EDIT, AbilitySubject.Item)
    );
  }
}
