/**
 * Per-command workspace change tracking → native `HEAD ↔ Working Tree` diff.
 *
 * The provider's file watcher and git probe are injected through the harness,
 * so the tests exercise the exact relay/host message path without spawning a
 * process or needing a real repository.
 */

import { strict as assert } from 'node:assert';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { after, test } from 'node:test';
import { createVscodeMock, installVscodeMock } from './helpers/vscodeMock';
import {
  cleanupSharedHarness,
  createProviderHarness,
  type ProviderHarness
} from './helpers/providerHarness';

after(cleanupSharedHarness);

async function bootGit(): Promise<ProviderHarness> {
  const harness = await createProviderHarness({ git: true });
  await harness.resolveView();
  await harness.send({ type: 'ready' });
  await harness.provider.newSession();
  return harness;
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 5));

test('a finished command posts diff chips for the files it touched', async () => {
  const harness = await bootGit();
  const tabId = harness.activeTabId();
  const file = path.join(harness.root, 'generated.txt');
  fs.writeFileSync(file, 'x\n');

  await harness.send({ type: 'command-started', tabId, command: 'generate' });
  // Arming the tracker is fire-and-forget in production; settle the microtasks.
  await settle();
  harness.fireFileChange(file);
  await harness.send({ type: 'command-finished', tabId, durationMs: 100 });
  await settle();

  const changes = harness
    .messagesOfType('command-changes')
    .find((message: { tabId: string }) => message.tabId === tabId);
  assert.ok(changes, 'the finished command announces its file changes');
  assert.equal(changes.total, 1);
  assert.equal(changes.files[0].path, 'generated.txt');
  assert.equal(changes.files[0].abs, file);
  assert.equal(changes.files[0].folder, harness.root);
  harness.dispose();
});

test('clicking a change chip opens the native vscode.diff command', async () => {
  const harness = await bootGit();
  const tabId = harness.activeTabId();
  const file = path.join(harness.root, 'edited.ts');
  fs.writeFileSync(file, 'const changed = true;\n');

  await harness.send({ type: 'command-started', tabId, command: 'edit' });
  await settle();
  harness.fireFileChange(file);
  await harness.send({ type: 'command-finished', tabId, durationMs: 80 });
  await settle();

  const changes = harness.messagesOfType('command-changes').at(-1);
  assert.ok(changes);
  await harness.send({ type: 'open-diff', file: changes.files[0] });

  const diff = harness.mockState.commands.find((entry) => entry.command === 'vscode.diff');
  assert.ok(diff, 'a native diff command was executed');
  const [left, right, title] = diff.args;
  assert.equal((left as { scheme: string }).scheme, 'termmoor-head');
  assert.equal((right as { fsPath: string }).fsPath, file);
  assert.match(String(title), /edited\.ts.*HEAD/);
  harness.dispose();
});

test('an Agent TUI with no command-end boundary still publishes chips', async () => {
  // claude/pi stay in the foreground for their whole session and never emit
  // 133;D. File edits alone (watcher events) must surface the diff chips.
  const harness = await createProviderHarness({ git: true, changeSettleMs: 20 });
  await harness.resolveView();
  await harness.send({ type: 'ready' });
  await harness.provider.newSession();
  const tabId = harness.activeTabId();
  const file = path.join(harness.root, 'tui-edit.ts');
  fs.writeFileSync(file, 'const a = 1;\n');

  await harness.send({ type: 'command-started', tabId, command: 'claude' });
  await settle();
  harness.fireFileChange(file);
  // No command-finished: wait past the debounce window.
  await new Promise((resolve) => setTimeout(resolve, 60));

  const changes = harness
    .messagesOfType('command-changes')
    .find((message: { tabId: string }) => message.tabId === tabId);
  assert.ok(changes, 'a long-running TUI edit publishes chips without a command boundary');
  assert.equal(changes.files[0].path, 'tui-edit.ts');
  harness.dispose();
});

test('watcher events arriving after command-finished are still captured', async () => {
  // The OS watcher fires tens of ms after the shell's 133;D. The settle grace
  // period must let those late events land before the change set is read.
  const harness = await createProviderHarness({ git: true, changeSettleMs: 30 });
  await harness.resolveView();
  await harness.send({ type: 'ready' });
  await harness.provider.newSession();
  const tabId = harness.activeTabId();
  const file = path.join(harness.root, 'late.txt');
  fs.writeFileSync(file, 'x\n');

  await harness.send({ type: 'command-started', tabId, command: 'work' });
  await settle();
  // Shell reports the command finished BEFORE the watcher delivers the change.
  await harness.send({ type: 'command-finished', tabId, durationMs: 50 });
  harness.fireFileChange(file);
  await new Promise((resolve) => setTimeout(resolve, 60));

  const changes = harness
    .messagesOfType('command-changes')
    .find((message: { tabId: string }) => message.tabId === tabId);
  assert.ok(changes, 'the late file change is still announced');
  assert.equal(changes.files[0].path, 'late.txt');
  harness.dispose();
});

test('commands with no file changes post nothing', async () => {
  const harness = await bootGit();
  const tabId = harness.activeTabId();
  await harness.send({ type: 'command-started', tabId, command: 'echo hi' });
  await harness.send({ type: 'command-finished', tabId, durationMs: 10 });
  await settle();
  assert.equal(harness.messagesOfType('command-changes').length, 0);
  harness.dispose();
});

test('a new command clears the previous command\'s change set', async () => {
  const harness = await bootGit();
  const tabId = harness.activeTabId();
  const file = path.join(harness.root, 'first.txt');
  fs.writeFileSync(file, '1\n');

  await harness.send({ type: 'command-started', tabId, command: 'first' });
  await settle();
  harness.fireFileChange(file);
  await harness.send({ type: 'command-finished', tabId, durationMs: 100 });
  await settle();
  assert.equal(harness.messagesOfType('command-changes').length, 1);

  await harness.send({ type: 'command-started', tabId, command: 'second' });
  await settle();
  await harness.send({ type: 'command-finished', tabId, durationMs: 100 });
  await settle();
  const changes = harness.messagesOfType('command-changes');
  assert.equal(changes.length, 2, 'a new command posts an empty replacement first');
  assert.equal(changes.at(-1).total, 0, 'the idle second command clears the previous chips');
  assert.equal(changes.at(-1).files.length, 0);
  harness.dispose();
});

test('a file reverted to HEAD publishes an empty replacement that clears the list', async () => {
  // Simulate: first publish sees a modified file, then the agent reverts it.
  // A clean file must yield an empty change message so the webview drops the
  // row it already rendered. The path stays in the live-TUI snapshot tracker.
  let clean = false;
  const harness = await createProviderHarness({
    git: true,
    changeSettleMs: 10,
    fileStats: async () => (clean ? null : { status: 'M' as const, additions: 1, deletions: 1 })
  });
  await harness.resolveView();
  await harness.send({ type: 'ready' });
  await harness.provider.newSession();
  const tabId = harness.activeTabId();
  const file = path.join(harness.root, 'reverted.txt');
  fs.writeFileSync(file, 'x\n');

  await harness.send({ type: 'command-started', tabId, command: 'tui' });
  await settle();
  harness.fireFileChange(file);
  await new Promise((resolve) => setTimeout(resolve, 40));

  const first = harness.messagesOfType('command-changes').at(-1);
  assert.ok(first, 'modified file is published');
  assert.equal(first.total, 1);

  // Agent reverts the file; the watcher fires again but git now sees clean.
  clean = true;
  harness.fireFileChange(file);
  await new Promise((resolve) => setTimeout(resolve, 40));

  const cleared = harness.messagesOfType('command-changes').at(-1);
  assert.ok(cleared, 'a replacement is published after the revert');
  assert.equal(cleared.total, 0, 'the empty replacement clears the previous row');
  assert.equal(cleared.files.length, 0);
  harness.dispose();
});

test('dismiss-changes keeps ignored paths from resurrecting in a live TUI', async () => {
  const harness = await createProviderHarness({ git: true, changeSettleMs: 10 });
  await harness.resolveView();
  await harness.send({ type: 'ready' });
  await harness.provider.newSession();
  const tabId = harness.activeTabId();
  const first = path.join(harness.root, 'agent-edit.ts');
  const second = path.join(harness.root, 'another-edit.ts');
  fs.writeFileSync(first, 'x\n');
  fs.writeFileSync(second, 'y\n');

  await harness.send({ type: 'command-started', tabId, command: 'tui' });
  await settle();
  harness.fireFileChange(first);
  await new Promise((resolve) => setTimeout(resolve, 40));
  assert.equal(harness.messagesOfType('command-changes').at(-1).files[0].path, 'agent-edit.ts');

  // User clicks × — webview deletes its local set and posts dismiss-changes.
  await harness.send({ type: 'dismiss-changes', tabId });

  // Agent touches another file. The dismissed path must stay gone.
  harness.fireFileChange(second);
  await new Promise((resolve) => setTimeout(resolve, 40));
  const after = harness.messagesOfType('command-changes').at(-1);
  assert.ok(after, 'a replacement is published for the new file');
  assert.equal(after.files.length, 1);
  assert.equal(after.files[0].path, 'another-edit.ts', 'dismissed path did not resurrect');

  // A fresh command makes previously dismissed paths eligible again.
  await harness.send({ type: 'command-started', tabId, command: 'tui2' });
  await settle();
  harness.fireFileChange(first);
  await new Promise((resolve) => setTimeout(resolve, 40));
  const fresh = harness.messagesOfType('command-changes').at(-1);
  assert.equal(fresh.files[0].path, 'agent-edit.ts', 'new command clears dismissals');
  harness.dispose();
});

test('out-of-workspace and .git paths are filtered from chips', async () => {
  const harness = await bootGit();
  const tabId = harness.activeTabId();
  const outside = path.join(path.dirname(harness.root), 'outside.txt');
  fs.writeFileSync(outside, 'x\n');

  await harness.send({ type: 'command-started', tabId, command: 'work' });
  await settle();
  harness.fireFileChange(outside);
  harness.fireFileChange(path.join(harness.root, '.git', 'config'));
  await harness.send({ type: 'command-finished', tabId, durationMs: 100 });
  await settle();

  assert.equal(harness.messagesOfType('command-changes').length, 0);
  harness.dispose();
});

test('a deleted tracked file appears as a D chip', async () => {
  // Deleting a file is a real change; it must not be dropped just because the
  // path no longer exists on disk. The host asks git, which reports ` D path`.
  const deleted = 'deleted.txt';
  const harness = await createProviderHarness({
    git: true,
    fileStats: async (_folder, rel) =>
      rel === deleted ? { status: 'D' as const, additions: 0, deletions: 3 } : null
  });
  await harness.resolveView();
  await harness.send({ type: 'ready' });
  await harness.provider.newSession();
  const tabId = harness.activeTabId();
  const abs = path.join(harness.root, deleted);

  await harness.send({ type: 'command-started', tabId, command: 'rm' });
  await settle();
  harness.fireFileChange(abs); // watcher delete event; file is already gone
  await harness.send({ type: 'command-finished', tabId, durationMs: 100 });
  await settle();

  const changes = harness.messagesOfType('command-changes').at(-1);
  assert.ok(changes, 'a deleted file is published');
  assert.equal(changes.total, 1);
  assert.equal(changes.files[0].path, deleted);
  assert.equal(changes.files[0].status, 'D');
  assert.equal(changes.files[0].deletions, 3);
  harness.dispose();
});

test('directory events do not publish an empty set that clears chips', async () => {
  const harness = await bootGit();
  const tabId = harness.activeTabId();
  const file = path.join(harness.root, 'kept.txt');
  fs.writeFileSync(file, 'x\n');

  await harness.send({ type: 'command-started', tabId, command: 'work' });
  await settle();
  harness.fireFileChange(file);
  await settle();
  assert.equal(harness.messagesOfType('command-changes').at(-1).total, 1);

  // A directory change used to debounce into an empty set that wiped chips.
  const dir = path.join(harness.root, 'new-dir');
  fs.mkdirSync(dir);
  harness.fireFileChange(dir);
  await settle();

  const last = harness.messagesOfType('command-changes').at(-1);
  assert.equal(last.total, 1, 'chips survive a directory event');
  assert.equal(last.files[0].path, 'kept.txt');
  harness.dispose();
});

test('a watcher event is not attributed to a different tracked tab', async () => {
  // With two tabs tracked and a file event while tab1 is active, tab2 must not
  // receive tab1's file (and vice versa) — that contamination made switching
  // back show phantom chips.
  const harness = await bootGit();
  const tab1 = harness.activeTabId();
  await harness.provider.newSession();
  const tab2 = harness.activeTabId();
  assert.notEqual(tab1, tab2);

  const file = path.join(harness.root, 'tab1-edit.ts');
  fs.writeFileSync(file, 'x\n');
  await harness.send({ type: 'command-started', tabId: tab1, command: 'work' });
  await harness.send({ type: 'command-started', tabId: tab2, command: 'work' });
  await settle();

  // Make tab1 active and fire the event; it belongs to tab1 only.
  await harness.send({ type: 'select-tab', tabId: tab1 });
  harness.fireFileChange(file);
  await settle();
  await harness.send({ type: 'command-finished', tabId: tab1, durationMs: 50 });
  await harness.send({ type: 'command-finished', tabId: tab2, durationMs: 50 });
  await settle();

  const tab2Changes = harness
    .messagesOfType('command-changes')
    .filter((m: { tabId: string }) => m.tabId === tab2);
  const leaked = tab2Changes.some((m: { files: { path: string }[] }) =>
    m.files.some((f) => f.path === 'tab1-edit.ts')
  );
  assert.equal(leaked, false, 'tab2 never receives tab1\'s file');
  harness.dispose();
});

test('a duplicate ready message does not clear tracked changes or dismissals', async () => {
  const harness = await createProviderHarness({ git: true, changeSettleMs: 10 });
  await harness.resolveView();
  await harness.send({ type: 'ready' });
  await harness.provider.newSession();
  const tabId = harness.activeTabId();
  const file = path.join(harness.root, 'dismissed.ts');
  fs.writeFileSync(file, 'x\n');

  await harness.send({ type: 'command-started', tabId, command: 'tui' });
  await settle();
  harness.fireFileChange(file);
  await new Promise((resolve) => setTimeout(resolve, 40));
  assert.equal(harness.messagesOfType('command-changes').at(-1).files[0].path, 'dismissed.ts');

  await harness.send({ type: 'dismiss-changes', tabId });
  // A second ready must be a no-op: it must not re-arm trackers and resurrect
  // the dismissed path. Count messages before the duplicate ready so only
  // newly published sets are checked — the original publish legitimately
  // contained the file before it was dismissed.
  const before = harness.messagesOfType('command-changes').length;
  await harness.send({ type: 'ready' });
  harness.fireFileChange(file);
  await new Promise((resolve) => setTimeout(resolve, 40));
  const after = harness.messagesOfType('command-changes').slice(before);
  const resurrected = after.some((m: { files: { path: string }[] }) =>
    m.files.some((f) => f.path === 'dismissed.ts')
  );
  assert.equal(resurrected, false, 'a duplicate ready does not resurrect a dismissed path');
  harness.dispose();
});

test('closing a tab forgets its tracked changes', async () => {
  const harness = await bootGit();
  const firstId = harness.activeTabId();
  const file = path.join(harness.root, 'orphan.txt');
  fs.writeFileSync(file, 'x\n');
  await harness.send({ type: 'command-started', tabId: firstId, command: 'work' });
  await settle();
  harness.fireFileChange(file);
  await settle();

  await harness.provider.newSession();
  const secondId = harness.activeTabId();
  assert.notEqual(firstId, secondId);
  // The closing tab is mid-command, so confirm the destructive close.
  harness.setWarningAnswer('Close');
  await harness.send({ type: 'close-tab', tabId: firstId });
  await settle();

  // A later watcher event must not publish anything for the closed tab.
  const before = harness.messagesOfType('command-changes').length;
  harness.fireFileChange(file);
  await settle();
  const forClosed = harness
    .messagesOfType('command-changes')
    .slice(before)
    .filter((m: { tabId: string }) => m.tabId === firstId);
  assert.equal(forClosed.length, 0, 'no changes published for a closed tab');
  harness.dispose();
});

test('a crafted open-diff path outside the workspace is refused', async () => {
  const harness = await bootGit();
  const outside = path.join(path.dirname(harness.root), 'secret.txt');
  const before = harness.mockState.commands.length;
  await harness.send({
    type: 'open-diff',
    file: { abs: outside, folder: harness.root, path: 'secret.txt', status: 'M' }
  });
  assert.equal(
    harness.mockState.commands.length,
    before,
    'no native diff is opened for an out-of-workspace path'
  );
  assert.ok(
    harness
      .messagesOfType('toast')
      .some((t: { message: string }) => /Outside workspace|不在工作区内/.test(t.message)),
    'a warning toast explains the refusal'
  );
  harness.dispose();
});

test('headDiffUri uses headPath for the left side of a rename diff', async () => {
  // A rename chip carries the old path in `headPath`; the content provider must
  // be pointed at that blob so the left side is not empty.
  const uninstall = installVscodeMock(createVscodeMock([process.cwd()]));
  try {
    const { headDiffUri } = await import('../src/git/headContent');
    const uri = headDiffUri({
      abs: '/work/new.txt',
      folder: '/work',
      path: 'new.txt',
      headPath: 'old.txt'
    });
    // The mock keeps the full URI string in `.path` for custom schemes.
    assert.match(String(uri.path), /old\.txt/);
    assert.match(String(uri.path), /path=old\.txt/);
    assert.doesNotMatch(String(uri.path), /path=new\.txt/);

    // Without headPath the file's own path is used (normal modified/untracked).
    const plain = headDiffUri({ abs: '/work/a.txt', folder: '/work', path: 'a.txt' });
    assert.match(String(plain.path), /path=a\.txt/);
  } finally {
    uninstall();
  }
});
