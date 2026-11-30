export interface TerminalStrings {
  appName: string;
  newTerminal: string;
  closeTerminal: string;
  closeOtherTerminals: string;
  restart: string;
  terminalStarting: string;
  terminalExited: string;
  copy: string;
  paste: string;
  clearTerminal: string;
  find: string;
  findPlaceholder: string;
  findNoResults: string;
  findPrev: string;
  findNext: string;
  close: string;
  jumpedCommandBlock: string;
  noCommandBlocks: string;
  contextAdded: string;
  contextQueued: string;
  longCommandDone: string;
  longCommandFailed: string;
  terminalBell: string;
  focusTerminal: string;
  errorPrefix: string;
  attentionNeeded: string;
  changesLabel: string;
  /** Summary prefix, e.g. `已更改` / `Changed`; count and unit follow. */
  changesSummary: string;
  /** Unit after the count, e.g. `个文件` / `files`. */
  changesUnit: string;
  changesClear: string;
  changesOpenDiff: string;
  changesNoGit: string;
  /** Suffix when the list is capped, e.g. `显示前 20 个`. */
  changesTruncated: string;
}

export interface TerminalTabInfo {
  id: string;
  title: string;
  /** Active foreground program hint so tab icons match the running Agent/CLI. */
  processHint?: string;
  /** Live working directory reported by shell integration. */
  cwd?: string;
  running: boolean;
  exited: boolean;
  exitCode?: number | null;
  /** Unread completion or bell badge for background tabs. */
  attention?: 'done' | 'warn' | 'bell';
}

/** A workspace file that changed while the terminal was busy. */
export interface TerminalChangedFile {
  /** Workspace-relative display path shown on the row. */
  path: string;
  /** Absolute working-tree path; the right side of the native diff. */
  abs: string;
  /** Absolute workspace folder root the file belongs to. */
  folder: string;
  /** SCM-style single-letter status and +/- line counts. */
  status: 'M' | 'A' | 'D' | 'C';
  additions?: number;
  deletions?: number;
  /** Old path of a rename/copy; the left side of the native diff uses it. */
  headPath?: string;
}

export interface TerminalState {
  cwd: string;
  tabs: TerminalTabInfo[];
  activeTabId: string;
  scrollback: number;
  strings: TerminalStrings;
  /** Monotonic snapshot id; the webview drops older snapshots. */
  seq: number;
}

export type HostToTerminal =
  | { type: 'init'; state: TerminalState }
  | { type: 'state'; state: TerminalState }
  | { type: 'terminal-data'; tabId: string; data: string }
  | { type: 'terminal-paste'; tabId: string; text: string }
  | { type: 'terminal-reset'; tabId: string }
  | { type: 'toast'; level: 'info' | 'warn' | 'error'; message: string }
  | { type: 'focus' }
  | {
      type: 'command-changes';
      tabId: string;
      /** Total number of changed files; `files` may be capped. */
      total: number;
      files: TerminalChangedFile[];
    };

export type TerminalToHost =
  | { type: 'ready' }
  | { type: 'terminal-input'; tabId: string; data: string }
  | { type: 'terminal-resize'; tabId: string; cols: number; rows: number }
  | { type: 'select-tab'; tabId: string; preserveFocus?: boolean }
  | { type: 'close-tab'; tabId: string }
  | { type: 'close-other-tabs'; tabId: string }
  | { type: 'reorder-tabs'; tabIds: string[] }
  | { type: 'new-session' }
  | { type: 'restart'; tabId?: string }
  | { type: 'open-path'; path: string; line?: number; column?: number }
  | { type: 'open-url'; url: string }
  | { type: 'command-started'; tabId: string; command: string }
  | { type: 'command-finished'; tabId: string; durationMs: number; exitCode?: number }
  | { type: 'cwd-change'; tabId: string; cwd: string }
  | { type: 'bell'; tabId: string }
  | { type: 'title-change'; tabId: string; title: string }
  | { type: 'paste-clipboard'; tabId?: string }
  | { type: 'copy'; text: string }
  | { type: 'open-diff'; file: TerminalChangedFile }
  /** xterm helper textarea focus/blur; gates Ctrl chords so they only reach the PTY from the terminal. */
  | { type: 'terminal-focus'; focused: boolean }
  /** Dismiss the current change set; paths stay ignored until a new command. */
  | { type: 'dismiss-changes'; tabId: string };
