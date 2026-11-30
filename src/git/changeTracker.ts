/**
 * Per-tab accumulation of workspace files that changed while a command ran.
 *
 * The provider relays `FileSystemWatcher` events into `record` while a command
 * is in flight (between the webview's `command-started` and `command-finished`
 * messages). `finish` hands back the deduplicated absolute paths so the
 * provider can turn them into native diff chips for the completed command.
 *
 * Pure string bookkeeping: no `vscode` import, no filesystem access, so the
 * nesting/reclaim rules are unit-testable on their own.
 */

/** Safety cap; a runaway `npm install` must not grow a set without bound. */
export const MAX_TRACKED_FILES = 500;

export class CommandChangeTracker {
  private readonly active = new Map<string, Set<string>>();

  /**
   * Start collecting for `tabId`. A command that never emitted `133;D` (agent
   * TUI swallowing the hook, a killed shell) leaves its tracker behind; the
   * next command start reclaims the slot instead of leaking files across
   * unrelated commands.
   */
  begin(tabId: string): void {
    this.active.set(tabId, new Set());
  }

  /** Record one changed file for every tab that is mid-command. */
  record(tabId: string, absPath: string): void {
    const files = this.active.get(tabId);
    if (!files || files.size >= MAX_TRACKED_FILES) {
      return;
    }
    files.add(absPath);
  }

  isActive(tabId: string): boolean {
    return this.active.has(tabId);
  }

  activeTabIds(): string[] {
    return [...this.active.keys()];
  }

  /**
   * Current paths without clearing. Agent TUIs (claude, pi, …) keep the tab
   * busy for their whole session and may never emit a command-end boundary;
   * publishing reads a snapshot instead of consuming the set.
   */
  snapshot(tabId: string): string[] {
    const files = this.active.get(tabId);
    return files ? [...files].sort() : [];
  }

  /** Ordered absolute paths for the finished command; the tracker is cleared. */
  finish(tabId: string): string[] {
    const files = this.active.get(tabId);
    if (!files) {
      return [];
    }
    this.active.delete(tabId);
    return [...files].sort();
  }

  discard(tabId: string): void {
    this.active.delete(tabId);
  }
}
