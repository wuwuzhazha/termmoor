/**
 * Quote one token for the interactive shell that Terminal Pro starts.
 *
 * Windows uses PowerShell, where a single-quoted string is literal and `''`
 * escapes a quote. POSIX shells use `'\''` for the same purpose. Newlines are
 * collapsed so an inserted path can never submit a command by itself.
 */
export function quoteForShell(value: string, platform: NodeJS.Platform = process.platform): string {
  // C1 controls (0x80-0x9F) must never survive quoting: bytes like 0x9B (CSI)
  // / 0x9D (OSC) can inject xterm escape sequences when the draft is typed
  // into the PTY. C0 newlines are collapsed separately below; other C0 bytes
  // are already collapsed by the caller's `oneLine` sanitizer.
  const clean = String(value ?? '')
    .replace(/[\u0080-\u009f]/g, ' ')
    .replace(/\r?\n/g, ' ');
  if (platform === 'win32') {
    return `'${clean.replace(/'/g, "''")}'`;
  }
  return `'${clean.replace(/'/g, `'\\''`)}'`;
}
