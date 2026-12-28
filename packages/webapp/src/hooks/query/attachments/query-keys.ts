// Attachments use local query keys scoped to the active organization.

// Query key factory
export const attachmentsKeys = {
  /**
   * Match all attachment queries.
   */
  all: () => ['ATTACHMENTS'] as const,
  /**
   * Match every page of the current organization's documents.
   */
  lists: (organizationId: string | null | undefined) =>
    [...attachmentsKeys.all(), 'list', organizationId] as const,
  /**
   * Keep the original file separate from its metadata.
   */
  file: (organizationId: string | null | undefined, key: string) =>
    [...attachmentsKeys.all(), 'file', organizationId, key] as const,
  /**
   * Scope the visible transaction references to this workspace and file.
   */
  links: (organizationId: string | null | undefined, key: string) =>
    [...attachmentsKeys.all(), 'links', organizationId, key] as const,
} as const;

// Grouped object for use in components/hooks
export const AttachmentsQueryKeys = {
  ATTACHMENTS: 'ATTACHMENTS',
} as const;
