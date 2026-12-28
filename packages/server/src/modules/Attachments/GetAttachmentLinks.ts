import type { Ability } from '@casl/ability';
import { Inject, Injectable } from '@nestjs/common';
import { ModuleRef } from '@nestjs/core';
import { groupBy } from 'lodash';
import type {
  TenantBaseModel,
  TenantModelProxy,
} from '../System/models/TenantBaseModel';
import { ATTACHMENT_TARGETS } from './constants';
import type { AttachmentTransactionDto } from './dtos/Attachment.dto';
import { DocumentModel } from './models/Document.model';

@Injectable()
export class GetAttachmentLinks {
  constructor(
    private readonly moduleRef: ModuleRef,
    @Inject(DocumentModel.name)
    private readonly documentModel: TenantModelProxy<typeof DocumentModel>,
  ) {}

  /**
   * Resolve a document's visible transactions with one tenant query per linked type.
   */
  async get(
    documentKey: string,
    ability: Ability,
  ): Promise<AttachmentTransactionDto[]> {
    const { links } = await this.documentModel()
      .query()
      .select('id')
      .findOne('key', documentKey)
      .withGraphFetched('links')
      .modifyGraph(
        'links',
        /**
         * Read each transaction once even if the document has duplicate links.
         */
        (query) => query.distinct('documentId', 'modelRef', 'modelId'),
      )
      .throwIfNotFound();

    const grouped = groupBy(links, 'modelRef');
    const transactions = await Promise.all(
      ATTACHMENT_TARGETS.map(
        /**
         * Resolve only known model tokens that the caller is permitted to view.
         */
        async ([modelRef, subject, column]) => {
          const group = grouped[modelRef];
          if (!group?.length || !ability.can('View', subject)) return [];

          const model = this.moduleRef.get<
            TenantModelProxy<typeof TenantBaseModel>
          >(modelRef, { strict: false });
          const ids = group.map(
            /**
             * Restrict the lookup to records attached to this document.
             */
            (link) => link.modelId,
          );
          const records = await model()
            .query()
            .select('id', `${column} as reference`)
            .findByIds(ids)
            .orderBy('id')
            .castTo<{ id: number; reference: string | null }[]>();
          return records.map(
            /**
             * Use the stable record ID for transactions without a display number.
             */
            ({ id, reference }) => ({
              modelRef,
              modelId: id,
              reference: reference?.trim() || String(id),
            }),
          );
        },
      ),
    );
    return transactions.flat();
  }
}
