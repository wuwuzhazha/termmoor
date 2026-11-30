export const TERMINAL_CTRL_KEYS: string[];
export function terminalCtrlCommand(key: string): string;
export function terminalCtrlContributions(): {
  commands: Array<{ command: string; title: string; category: string }>;
  keybindings: Array<{ command: string; key: string; mac: string; when: string }>;
};
