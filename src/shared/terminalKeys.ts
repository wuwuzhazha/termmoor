/**
 * Ctrl chords that a TUI (pi, readline, emacs) expects, but that VS Code's
 * editor keybindings swallow before a webview ever sees the keydown.
 *
 * The value is the byte the PTY should receive. Letters are the ASCII control
 * codes. `Ctrl+A` is not here: it belongs to the TUI itself (pi binds it to
 * "move to line start") and faking a selection in the webview would not
 * change what the TUI deletes.
 */
export const TERMINAL_CTRL_KEYS: Readonly<Record<string, string>> = {
  b: '\u0002',
  d: '\u0004',
  e: '\u0005',
  f: '\u0006',
  g: '\u0007',
  h: '\u0008',
  k: '\u000b',
  l: '\u000c',
  n: '\u000e',
  o: '\u000f',
  p: '\u0010',
  q: '\u0011',
  r: '\u0012',
  s: '\u0013',
  t: '\u0014',
  u: '\u0015',
  w: '\u0017',
  x: '\u0018',
  y: '\u0019',
  z: '\u001a',
  backspace: '\u0008',
  '[': '\u001b',
  ']': '\u001d',
  '\\': '\u001c',
  '/': '\u001f'
};

/** Command ids contributed for the chords above, keyed by the same letter. */
export function terminalCtrlCommand(key: string): string {
  return `agentTerminal.ctrl.${key}`;
}
