export interface UploadedAttachment
  extends Pick<Express.Multer.File, 'mimetype' | 'size' | 'originalname'> {
  key: string;
}

export interface AttachmentLinkDTO {
  key: string;
}

export enum AttachmentAction {
  View = 'View',
  Create = 'Create',
  Delete = 'Delete',
}
