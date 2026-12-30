/** Mentions are stored as @[id:Name]; show them as @Name. */
export function readableMentions(body: string): string {
  return body.replace(/@\[\d+:([^\]]+)\]/g, "@$1");
}

/** A message as one plain excerpt, without Markdown marks. */
export function plainText(body: string): string {
  return readableMentions(body).replace(/\*\*|__|`/g, "").replace(/^\s*(#+|[-*>])\s+/gm, "");
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
