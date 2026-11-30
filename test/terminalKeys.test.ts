/**
 * The Ctrl chords a TUI needs exist in three places that must agree: the byte
 * table the extension writes, the command ids it registers, and the keybindings
 * the packager adds to the manifest.
 */

import { strict as assert } from 'node:assert';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { test } from 'node:test';
import { TERMINAL_CTRL_KEYS, terminalCtrlCommand } from '../src/shared/terminalKeys';
import {
  TERMINAL_CTRL_KEYS as PACKAGED_KEYS,
  terminalCtrlCommand as packagedCommand,
  terminalCtrlContributions
} from '../scripts/terminal-keybindings.mjs';

interface PackagedBinding {
  command: string;
  key: string;
  mac: string;
  when: string;
}

test('every TUI ctrl chord has a matching command and a control byte', () => {
  assert.deepEqual(Object.keys(TERMINAL_CTRL_KEYS), PACKAGED_KEYS);
  assert.equal(TERMINAL_CTRL_KEYS.e, '\u0005');
  assert.equal(TERMINAL_CTRL_KEYS.k, '\u000b');
  assert.equal(TERMINAL_CTRL_KEYS.w, '\u0017');
  assert.equal(TERMINAL_CTRL_KEYS.u, '\u0015');
  assert.equal(terminalCtrlCommand('a'), packagedCommand('a'));
  // Ctrl+Space is Windows' IME toggle; never intercept it.
  assert.equal(TERMINAL_CTRL_KEYS.space, undefined);
  assert.equal(PACKAGED_KEYS.includes('space'), false);
});

test('the packager contributes one hidden command and one binding per chord', () => {
  const { commands, keybindings } = terminalCtrlContributions() as {
    commands: Array<{ command: string }>;
    keybindings: PackagedBinding[];
  };
  assert.equal(commands.length, PACKAGED_KEYS.length);
  assert.equal(keybindings.length, PACKAGED_KEYS.length);
  const bound = keybindings.find((entry: PackagedBinding) => entry.key === 'ctrl+e');
  assert.ok(bound);
  assert.equal(bound.command, 'agentTerminal.ctrl.e');
  assert.equal(bound.mac, 'cmd+e');
  assert.equal(
    bound.when,
    'focusedView == agentTerminal.view && agentTerminal.terminalFocused',
    'host chords must only fire while xterm has focus'
  );
  assert.equal(
    keybindings.some((entry: PackagedBinding) => entry.key === 'ctrl+a'),
    false,
    'Ctrl+A belongs to the TUI (pi binds it to line start); do not hijack it'
  );
  assert.equal(
    keybindings.some((entry: PackagedBinding) => entry.key === 'ctrl+space'),
    false,
    'Ctrl+Space toggles the Windows IME; do not hijack it'
  );
});

test('xterm focus/blur drives the agentTerminal.terminalFocused context key', () => {
  const root = path.resolve(__dirname, '..');
  const viewTs = fs.readFileSync(path.join(root, 'webview', 'terminal', 'TerminalView.ts'), 'utf8');
  const mainTs = fs.readFileSync(path.join(root, 'webview', 'main.ts'), 'utf8');
  const providerTs = fs.readFileSync(path.join(root, 'src', 'TerminalProvider.ts'), 'utf8');

  // The helper textarea's focus and blur both notify the mount caller.
  assert.match(viewTs, /addEventListener\('focus', onTextAreaFocus\)/);
  assert.match(viewTs, /addEventListener\('blur', onTextAreaBlur\)/);
  assert.match(viewTs, /options\.onFocusChange\?\.\(true\)/);
  assert.match(viewTs, /options\.onFocusChange\?\.\(false\)/);

  // main.ts forwards that into a terminal-focus postMessage.
  assert.match(
    mainTs,
    /onFocusChange: \(focused\) => post\(\{ type: 'terminal-focus', focused \}/
  );

  // The host maintains the context key consumed by the keybinding when clause.
  assert.match(providerTs, /case 'terminal-focus':/);
  assert.match(providerTs, /'setContext',\s*'agentTerminal\.terminalFocused'/);
});
