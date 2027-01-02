import { Model } from 'objection';
import { SystemModel } from '@/modules/System/models/SystemModel';
import { UserTenant } from '@/modules/System/models/UserTenant.model';
import type { SystemUser } from '@/modules/System/models/SystemUser';

/** One address per membership, including separate addresses for the same user in other organizations. */
export class DocumentInbox extends SystemModel {
  static tableName = 'document_inboxes';
  membershipId: number;
  alias: string;
  enabled: boolean;
  automaticEmail: string | null;
  automaticSince: Date | null;
  codeEmail: string | null;
  codeHash: string | null;
  codeSentAt: Date | null;
  codeAttempts: number;
  membership: UserTenant & { user: SystemUser };

  /** Look up the owning workspace without relying on incoming request headers. */
  static get relationMappings() {
    return {
      membership: {
        relation: Model.BelongsToOneRelation,
        modelClass: UserTenant,
        join: { from: 'document_inboxes.membershipId', to: 'user_tenants.id' },
      },
    };
  }
}
