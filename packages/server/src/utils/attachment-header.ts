/** Builds a `Content-Disposition` header that downloads a file under the given name. */
export const attachmentHeader = (filename: string): string => {
  // Node refuses header values with letters outside Latin-1, so the real name
  // is percent-encoded and older clients get an ASCII version of it.
  const ascii = filename.replace(/[^\x20-\x7e]|["\\]/g, '_');
  const encoded = encodeURIComponent(filename).replace(
    /['()*]/g,
    /** Percent-encodes a character that encodeURIComponent leaves as is. */
    (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`,
  );
  return `attachment; filename="${ascii}"; filename*=UTF-8''${encoded}`;
};
