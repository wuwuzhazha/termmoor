/**
 * Explorer context menu: cited paths of files and folders paste into the
 * active terminal input line and are never submitted.
 */

import { strict as assert } from 'node:assert';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { after, test } from 'node:test';
import { buildSendPayload, composeSendDraft } from '../src/contextPayload';
import {
  cleanupSharedHarness,
  createProviderHarness
} from './helpers/providerHarness';

after(cleanupSharedHarness);

test('sendResourceToTerminal pastes workspace-relative file and folder paths', async () => {
  const harness = await createProviderHarness();
  await harness.resolveView();
  await harness.send({ type: 'ready' });
  const tab = harness.tab(harness.activeTabId());
  assert.ok(tab);

  fs.mkdirSync(path.join(harness.root, 'assets'), { recursive: true });
  fs.writeFileSync(path.join(harness.root, 'readme.md'), 'hello\n');

  const folder = harness.uri(path.join(harness.root, 'assets'));
  const file = harness.uri(path.join(harness.root, 'readme.md'));

  const writesBefore = tab.service.writes.length;
  await harness.provider.sendResourceToTerminal(folder, [folder, file]);

  const pastes = harness.messagesOfType('terminal-paste');
  assert.equal(pastes.length, 1);
  assert.equal(pastes[0].tabId, tab.id);
  assert.equal(pastes[0].text, 'assets\nreadme.md:1-2\n');
  assert.equal(
    String(pastes[0].text).endsWith('\n'),
    true,
    'a trailing newline advances to the next input line'
  );
  assert.equal(tab.service.writes.length, writesBefore, 'nothing is typed into the PTY');
  assert.equal(
    harness.mockState.commands.some(
      (entry: { command: string }) => entry.command === 'workbench.view.extension.agentTerminal'
    ),
    false,
    'context insertion never re-reveals the view (that reflow flashes an agent TUI)'
  );
  harness.dispose();
});

test('sendResourceToTerminal cites out-of-workspace resources relative to the active cwd', async () => {
  const harness = await createProviderHarness();
  await harness.resolveView();
  await harness.send({ type: 'ready' });
  const tab = harness.tab(harness.activeTabId());
  assert.ok(tab);

  // A real file outside every workspace root. The provider must cite it
  // relative to the tab's cwd (docs/ACCEPTANCE.md section 3), not absolutely.
  const outsideDir = fs.mkdtempSync(path.join(os.tmpdir(), 'termmoor-outside-'));
  try {
    const outsideFile = path.join(outsideDir, 'outside-note.md');
    fs.writeFileSync(outsideFile, 'first\nsecond\n');

    const resource = harness.uri(outsideFile);
    const writesBefore = tab.service.writes.length;
    await harness.provider.sendResourceToTerminal(resource, [resource]);

    const pastes = harness.messagesOfType('terminal-paste');
    assert.equal(pastes.length, 1);
    const expectedRelative = path.relative(tab.cwd, outsideFile);
    assert.equal(path.isAbsolute(expectedRelative), false, 'the relative path must not be absolute');
    assert.match(expectedRelative, /\.\.(?:[\\/]|$)/, 'the relative path escapes the cwd');
    assert.equal(
      pastes[0].text,
      `${composeSendDraft(
        buildSendPayload({
          path: expectedRelative,
          lineCount: 3,
          platform: process.platform
        }),
        undefined,
        process.platform
      )}\n`,
      'the cited path is cwd-relative with its whole-file line range and a trailing newline'
    );
    assert.equal(String(pastes[0].text).includes(outsideFile), false, 'no absolute path is pasted');
    assert.equal(tab.service.writes.length, writesBefore, 'nothing is typed into the PTY');
  } finally {
    fs.rmSync(outsideDir, { recursive: true, force: true });
    harness.dispose();
  }
});

test('sendResourceToTerminal ignores a missing resource and reports it', async () => {
  const harness = await createProviderHarness();
  await harness.resolveView();
  await harness.send({ type: 'ready' });

  const missing = harness.uri(path.join(harness.root, 'gone.txt'));
  await harness.provider.sendResourceToTerminal(missing);

  assert.equal(harness.messagesOfType('terminal-paste').length, 0);
  assert.ok(harness.warnings.length >= 1, 'a missing resource is reported');
  harness.dispose();
});
