import * as vscode from 'vscode';
import { HeadContentProvider, HEAD_SCHEME } from './git/headContent';
import { TERMINAL_CTRL_KEYS, terminalCtrlCommand } from './shared/terminalKeys';
import { TerminalProvider } from './TerminalProvider';

export function activate(context: vscode.ExtensionContext): void {
  const provider = new TerminalProvider(context);

  context.subscriptions.push(
    provider,
    vscode.window.registerWebviewViewProvider('agentTerminal.view', provider, {
      webviewOptions: { retainContextWhenHidden: true }
    }),
    // Serves the `HEAD:` side of the native diffs opened from the changes strip.
    vscode.workspace.registerTextDocumentContentProvider(HEAD_SCHEME, new HeadContentProvider())
  );

  const register = (id: string, handler: (...args: never[]) => unknown): void => {
    context.subscriptions.push(
      vscode.commands.registerCommand(id, (...args: never[]) => handler(...args))
    );
  };

  register('agentTerminal.focus', () => provider.show());
  register('agentTerminal.openSidebar', () => provider.show());
  register('agentTerminal.newSession', () => provider.newSession());
  register('agentTerminal.sendToTerminal', () => provider.sendSelectionOrFile());
  register(
    'agentTerminal.sendResourceToTerminal',
    (uri?: vscode.Uri, selected?: vscode.Uri[]) => provider.sendResourceToTerminal(uri, selected)
  );
  // Ctrl chords the editor would otherwise consume. Each one writes its control
  // byte into the focused TermMoor PTY so the running program can see it.
  // Ctrl+A is deliberately absent: it belongs to the TUI itself (pi binds it
  // to "move to line start"), and a fake webview selection would not change
  // what the TUI deletes.
  for (const [key, data] of Object.entries(TERMINAL_CTRL_KEYS)) {
    register(terminalCtrlCommand(key), () => provider.sendControl(data));
  }
}

export function deactivate(): void {
  // Disposables registered on the extension context are released by VS Code.
}
