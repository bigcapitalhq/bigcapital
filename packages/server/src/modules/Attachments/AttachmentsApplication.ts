import { EventEmitter2 } from '@nestjs/event-emitter';
import { trackWorkflow } from '@/modules/EventsTracker/workflow-events';
import type { Ability } from '@casl/ability';
import { Injectable } from '@nestjs/common';
import { UploadDocument } from './UploadDocument';
import { DeleteAttachment } from './DeleteAttachment';
import { GetAttachment } from './GetAttachment';
import { GetAttachmentLinks } from './GetAttachmentLinks';
import { LinkAttachment } from './LinkAttachment';
import { UnlinkAttachment } from './UnlinkAttachment';
import { GetAttachmentPresignedUrl } from './GetAttachmentPresignedUrl';
import type { UploadedAttachment } from './Attachments.types';
import type {
  AttachmentsListDto,
  GetAttachmentsQueryDto,
} from './dtos/Attachment.dto';

@Injectable()
export class AttachmentsApplication {
  /** Report successful document changes without passing storage metadata to analytics. */
  constructor(
    private readonly eventEmitter: EventEmitter2,
    private readonly uploadDocumentService: UploadDocument,
    private readonly deleteDocumentService: DeleteAttachment,
    private readonly getDocumentService: GetAttachment,
    private readonly getAttachmentLinks: GetAttachmentLinks,
    private readonly linkDocumentService: LinkAttachment,
    private readonly unlinkDocumentService: UnlinkAttachment,
    private readonly getPresignedUrlService: GetAttachmentPresignedUrl,
  ) {}

  /**
   * Lists a page of the tenant's uploaded documents.
   */
  public list(query: GetAttachmentsQueryDto): Promise<AttachmentsListDto> {
    return this.getDocumentService.getAttachments(query);
  }

  /**
   * Return the linked transactions visible to the requesting user.
   */
  public links(documentKey: string, ability: Ability) {
    return this.getAttachmentLinks.get(documentKey, ability);
  }

  /**
   * Saves the metadata of uploaded document to S3 on database.
   * @param {} file
   * @returns {Promise<Document>}
   */
  public async upload(file: UploadedAttachment) {
    const document = await this.uploadDocumentService.upload(file);
    trackWorkflow(this.eventEmitter, 'Document uploaded');
    return document;
  }

  /**
   * Deletes the give file attachment file key.
   * @param {string} documentKey
   * @returns {Promise<void>}
   */
  public async delete(documentKey: string) {
    await this.deleteDocumentService.delete(documentKey);
    trackWorkflow(this.eventEmitter, 'Document deleted');
  }

  /**
   * Retrieves the document data.
   * @param {string} documentKey
   */
  public get(documentKey: string) {
    return this.getDocumentService.getAttachment(documentKey);
  }

  /**
   * Links the given document to resource model.
   * @param {string} filekey
   * @param {string} modelRef
   * @param {number} modelId
   * @returns
   */
  public link(filekey: string, modelRef: string, modelId: number) {
    return this.linkDocumentService.link(filekey, modelRef, modelId);
  }

  /**
   * Unlinks the given document from resource model.
   * @param {string} filekey
   * @param {string} modelRef
   * @param {number} modelId
   * @returns
   */
  public unlink(filekey: string, modelRef: string, modelId: number) {
    return this.unlinkDocumentService.unlink(filekey, modelRef, modelId);
  }

  /**
   * Retrieves the presigned url of the given attachment key.
   * @param {string} key
   * @returns {Promise<string>}
   */
  public getPresignedUrl(key: string): Promise<string> {
    return this.getPresignedUrlService.getPresignedUrl(key);
  }
}
