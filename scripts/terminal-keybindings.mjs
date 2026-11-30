/**
 * Ctrl chords a TUI needs. Kept in sync with `src/shared/terminalKeys.ts`:
 * the test compares the two, so a letter added to one without the other fails.
 */
export const TERMINAL_CTRL_KEYS = [
  'b',
  'd',
  'e',
  'f',
  'g',
  'h',
  'k',
  'l',
  'n',
  'o',
  'p',
  'q',
  'r',
  's',
  't',
  'u',
  'w',
  'x',
  'y',
  'z',
  'backspace',
  '[',
  ']',
  '\\',
  '/'
];

export function terminalCtrlCommand(key) {
  return `agentTerminal.ctrl.${key}`;
}

/** Manifest entries: one hidden command and one keybinding per chord. */
export function terminalCtrlContributions() {
  return {
    commands: TERMINAL_CTRL_KEYS.map((key) => ({
      command: terminalCtrlCommand(key),
      title: `Send Ctrl+${key.length === 1 ? key.toUpperCase() : key} to TermMoor`,
      category: 'TermMoor'
    })),
    keybindings: TERMINAL_CTRL_KEYS.map((key) => ({
      command: terminalCtrlCommand(key),
      key: `ctrl+${key}`,
      mac: `cmd+${key}`,
      // Only fire when xterm's textarea actually has focus. Otherwise Ctrl+S
      // etc. would reach the PTY while the user typed in search/tab/menu UI.
      when: 'focusedView == agentTerminal.view && agentTerminal.terminalFocused'
    }))
  };
}
