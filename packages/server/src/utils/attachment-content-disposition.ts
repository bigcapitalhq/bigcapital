/** Builds an ASCII attachment header with a UTF-8 filename for clients that support RFC 6266. */
export function attachmentContentDisposition(filename: string): string {
  // Keep document numbers in one filename and discard control characters and unpaired surrogates.
  const name = filename.replace(/[/\\\p{Cc}\p{Cs}]/gu, '_');
  const fallback = name.replace(/[^\x20-\x7e]|[";%]/gu, '_');
  const disposition = `attachment; filename="${fallback}"`;
  if (fallback === name) {
    return disposition;
  }

  const encoded = encodeURIComponent(name).replace(
    /['()*]/g,
    /** Escape the remaining characters reserved by RFC 5987. */
    (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`,
  );
  return `${disposition}; filename*=UTF-8''${encoded}`;
}
