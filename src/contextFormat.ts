/**
 * Pure text helpers shared by the context bridge and its tests.
 *
 * This module has no `vscode` import and no side effects, so it can be bundled
 * into `node --test` without an extension host.
 */

/** Upper bound for file/terminal content written to a context file (characters). */
export const MAX_CONTENT_CHARS = 200_000;

/**
 * VS Code selection ends are exclusive. An end at column 0 of the next line
 * means the selection stops before that line, so the last included line is
 * `endLine` itself rather than `endLine + 1` (both arguments are 0-based).
 */
export function selectionEndLine(
  startLine: number,
  endLine: number,
  endCharacter: number
): number {
  if (endCharacter === 0 && endLine > startLine) {
    return endLine;
  }
  return endLine + 1;
}

/**
 * 1-based line count of text, matching an editor buffer: a trailing newline
 * still leaves the empty last line, and an empty file is line 1.
 */
export function displayLineCount(text: string): number {
  const normalized = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  if (normalized.length === 0) {
    return 1;
  }
  return normalized.split('\n').length;
}

/** Clip inline content and say so instead of silently shortening it. */
export function capText(
  text: string,
  limit = MAX_CONTENT_CHARS
): { text: string; truncated: boolean } {
  if (text.length <= limit) {
    return { text, truncated: false };
  }
  return { text: `${text.slice(0, limit)}\n… (truncated)`, truncated: true };
}

/**
 * Decode file bytes, refusing anything that looks binary (a NUL byte).
 *
 * UTF-16 text legitimately contains NUL bytes for ASCII code points, so a BOM
 * is honoured first: `FF FE` decodes as UTF-16LE and `FE FF` as UTF-16BE.
 * Without a BOM the bytes still fall through to the NUL-binary check.
 */
export function decodeText(bytes: Uint8Array): { text: string; binary: boolean } {
  const buffer = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (buffer.length >= 2) {
    if (buffer[0] === 0xff && buffer[1] === 0xfe) {
      return { text: buffer.toString('utf16le', 2), binary: false };
    }
    if (buffer[0] === 0xfe && buffer[1] === 0xff) {
      const swapped = Buffer.from(buffer.subarray(2));
      for (let index = 0; index + 1 < swapped.length; index += 2) {
        const byte = swapped[index];
        swapped[index] = swapped[index + 1];
        swapped[index + 1] = byte;
      }
      return { text: swapped.toString('utf16le'), binary: false };
    }
  }
  if (buffer.includes(0)) {
    return { text: '', binary: true };
  }
  return { text: buffer.toString('utf8'), binary: false };
}
