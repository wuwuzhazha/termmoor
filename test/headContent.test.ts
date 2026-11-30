/**
 * `git show HEAD:<rel>` is the left side of every native diff TermMoor opens.
 * These tests run against a throwaway repository so the exact failure modes
 * (untracked file, missing path, no repository) are covered for real.
 */

import { strict as assert } from 'node:assert';
import { execFileSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { after, before, describe, it } from 'node:test';
import { createVscodeMock, installVscodeMock } from './helpers/vscodeMock';

let uninstall: (() => void) | undefined;

before(() => {
  // `headContent` imports `vscode` for the provider class; the pure helpers
  // under test never touch it, but the module still loads against a mock.
  uninstall = installVscodeMock(createVscodeMock([os.tmpdir()]));
});
after(() => uninstall?.());

function git(cwd: string, ...args: string[]): void {
  execFileSync('git', args, { cwd });
}

function hasGit(): boolean {
  try {
    execFileSync('git', ['--version']);
    return true;
  } catch {
    return false;
  }
}

describe('gitShowHeadFile', () => {
  let repo: string;

  before(() => {
    // Note: a node:test `before` hook receives no `t.skip`, so a missing git is
    // handled by leaving `repo` unset; each `it` below skips explicitly.
    if (!hasGit()) {
      return;
    }
    repo = fs.mkdtempSync(path.join(os.tmpdir(), 'termmoor-git-'));
    git(repo, 'init');
    git(repo, 'config', 'user.email', 'test@example.com');
    git(repo, 'config', 'user.name', 'test');
    fs.writeFileSync(path.join(repo, 'a.txt'), 'committed content\n');
    git(repo, 'add', '.');
    git(repo, 'commit', '-m', 'init');
  });

  after(() => {
    if (repo) {
      fs.rmSync(repo, { recursive: true, force: true });
    }
  });

  it('returns the committed blob for a tracked file', async (t) => {
    if (!hasGit()) {
      t.skip('git not available');
      return;
    }
    const { gitShowHeadFile } = await import('../src/git/headContent');
    const content = await gitShowHeadFile(repo, 'a.txt');
    assert.equal(content, 'committed content\n');
  });

  it('strips the workspace-folder prefix from the rel path', async (t) => {
    if (!hasGit()) {
      t.skip('git not available');
      return;
    }
    const { gitShowHeadFile } = await import('../src/git/headContent');
    // In a multi-root workspace `asRelativePath(uri, true)` yields
    // `<folder-name>/a.txt`; git must still find the blob at `a.txt`.
    const prefixed = `${path.basename(repo)}/a.txt`;
    const content = await gitShowHeadFile(repo, prefixed);
    assert.equal(content, 'committed content\n');
  });

  it('degrades to empty content for an untracked file (new-file diff)', async (t) => {
    if (!hasGit()) {
      t.skip('git not available');
      return;
    }
    const { gitShowHeadFile } = await import('../src/git/headContent');
    const content = await gitShowHeadFile(repo, 'not-committed.txt');
    assert.equal(content, '');
  });

  it('degrades to empty content outside any repository', async (t) => {
    if (!hasGit()) {
      t.skip('git not available');
      return;
    }
    const { gitShowHeadFile } = await import('../src/git/headContent');
    const bare = fs.mkdtempSync(path.join(os.tmpdir(), 'termmoor-nogit-'));
    try {
      const content = await gitShowHeadFile(bare, 'a.txt');
      assert.equal(content, '');
    } finally {
      fs.rmSync(bare, { recursive: true, force: true });
    }
  });
});

describe('isGitAvailable', () => {
  it('matches whatever git the test machine actually has', async (t) => {
    if (!hasGit()) {
      t.skip('git not available');
      return;
    }
    const { isGitAvailable } = await import('../src/git/headContent');
    assert.equal(await isGitAvailable(), hasGit());
  });
});

describe('gitFileStats', () => {
  let repo: string;

  before(() => {
    // See the note in gitShowHeadFile's before hook about `t.skip` in hooks.
    if (!hasGit()) {
      return;
    }
    repo = fs.mkdtempSync(path.join(os.tmpdir(), 'termmoor-stats-'));
    git(repo, 'init');
    git(repo, 'config', 'user.email', 'test@example.com');
    git(repo, 'config', 'user.name', 'test');
    fs.writeFileSync(path.join(repo, 'clean.txt'), 'line1\nline2\n');
    git(repo, 'add', '.');
    git(repo, 'commit', '-m', 'init');
  });

  after(() => {
    if (repo) {
      fs.rmSync(repo, { recursive: true, force: true });
    }
  });

  it('returns null for a file that is clean relative to HEAD', async (t) => {
    if (!hasGit()) {
      t.skip('git not available');
      return;
    }
    const { gitFileStats } = await import('../src/git/headContent');
    assert.equal(await gitFileStats(repo, 'clean.txt'), null);
  });

  it('returns null after a modification is reverted back to HEAD', async (t) => {
    if (!hasGit()) {
      t.skip('git not available');
      return;
    }
    const { gitFileStats } = await import('../src/git/headContent');
    fs.writeFileSync(path.join(repo, 'clean.txt'), 'reverted temporarily\n');
    assert.ok(await gitFileStats(repo, 'clean.txt'));
    fs.writeFileSync(path.join(repo, 'clean.txt'), 'line1\nline2\n');
    assert.equal(await gitFileStats(repo, 'clean.txt'), null);
  });

  it('strips the workspace-folder prefix and still finds the stats', async (t) => {
    if (!hasGit()) {
      t.skip('git not available');
      return;
    }
    const { gitFileStats } = await import('../src/git/headContent');
    fs.writeFileSync(path.join(repo, 'clean.txt'), 'line1\nline2\nline3\n');
    const prefixed = `${path.basename(repo)}/clean.txt`;
    const stats = await gitFileStats(repo, prefixed);
    assert.ok(stats, 'a prefixed rel from a multi-root workspace is still detected');
    assert.equal(stats.status, 'M');
    assert.equal(stats.additions, 1);
    git(repo, 'reset', '--hard', 'HEAD');
  });

  it('counts a staged change against HEAD (numstat compares to HEAD, not index)', async (t) => {
    if (!hasGit()) {
      t.skip('git not available');
      return;
    }
    const { gitFileStats } = await import('../src/git/headContent');
    fs.writeFileSync(path.join(repo, 'clean.txt'), 'line1\nline2\nline3\n');
    git(repo, 'add', 'clean.txt');
    const stats = await gitFileStats(repo, 'clean.txt');
    assert.ok(stats);
    assert.equal(stats.status, 'M');
    assert.equal(stats.additions, 1);
    assert.equal(stats.deletions, 0);
    // Restore the repo for other tests.
    git(repo, 'reset', '--hard', 'HEAD');
  });

  it('reports a deleted tracked file as D with its deletion count', async (t) => {
    if (!hasGit()) {
      t.skip('git not available');
      return;
    }
    const { gitFileStats } = await import('../src/git/headContent');
    fs.writeFileSync(path.join(repo, 'gone.txt'), 'a\nb\nc\n');
    git(repo, 'add', 'gone.txt');
    git(repo, 'commit', '-m', 'add gone');
    fs.unlinkSync(path.join(repo, 'gone.txt'));
    const stats = await gitFileStats(repo, 'gone.txt');
    assert.ok(stats);
    assert.equal(stats.status, 'D');
    assert.equal(stats.deletions, 3);
  });

  it('reports a renamed file as C with zero line changes and its old headPath', async (t) => {
    if (!hasGit()) {
      t.skip('git not available');
      return;
    }
    const { gitFileStats } = await import('../src/git/headContent');
    fs.writeFileSync(path.join(repo, 'rename-me.txt'), 'a\nb\n');
    git(repo, 'add', 'rename-me.txt');
    git(repo, 'commit', '-m', 'add rename-me');
    git(repo, 'mv', 'rename-me.txt', 'renamed.txt');
    const stats = await gitFileStats(repo, 'renamed.txt');
    assert.ok(stats, 'the new path of a rename is detected');
    assert.equal(stats.status, 'C');
    assert.equal(stats.additions, 0);
    assert.equal(stats.deletions, 0);
    assert.equal(stats.headPath, 'rename-me.txt', 'the HEAD side is the old path');
  });

  it('treats a staged delete followed by re-creation as M, not D', async (t) => {
    if (!hasGit()) {
      t.skip('git not available');
      return;
    }
    const { gitFileStats } = await import('../src/git/headContent');
    fs.writeFileSync(path.join(repo, 'reborn.txt'), 'a\nb\nc\n');
    git(repo, 'add', 'reborn.txt');
    git(repo, 'commit', '-m', 'add reborn');
    // Stage the deletion, then re-create the same name in the worktree.
    fs.unlinkSync(path.join(repo, 'reborn.txt'));
    git(repo, 'add', '-u', 'reborn.txt');
    fs.writeFileSync(path.join(repo, 'reborn.txt'), 'a\nb\nc\nd\n');
    // Porcelain now has both `D  reborn.txt` and `?? reborn.txt`.
    const stats = await gitFileStats(repo, 'reborn.txt');
    assert.ok(stats);
    assert.equal(stats.status, 'M', 'a re-created file has worktree content: modification');
  });

  it('reports an untracked file as added with its line count', async (t) => {
    if (!hasGit()) {
      t.skip('git not available');
      return;
    }
    const { gitFileStats } = await import('../src/git/headContent');
    fs.writeFileSync(path.join(repo, 'untracked.txt'), 'a\nb\n');
    const stats = await gitFileStats(repo, 'untracked.txt');
    assert.ok(stats);
    assert.equal(stats.status, 'A');
    assert.equal(stats.additions, 2);
  });

  it('preserves empty lines in the middle of an untracked file', async (t) => {
    if (!hasGit()) {
      t.skip('git not available');
      return;
    }
    const { gitFileStats } = await import('../src/git/headContent');
    // 3 content lines + 1 empty middle line = 4 lines; a trailing newline must
    // not create a phantom 5th line.
    fs.writeFileSync(path.join(repo, 'blanks.txt'), 'a\n\nb\nc\n');
    const stats = await gitFileStats(repo, 'blanks.txt');
    assert.ok(stats);
    assert.equal(stats.additions, 4);
  });

  it('counts the last line of an untracked file without a trailing newline', async (t) => {
    if (!hasGit()) {
      t.skip('git not available');
      return;
    }
    const { gitFileStats } = await import('../src/git/headContent');
    fs.writeFileSync(path.join(repo, 'no-eol.txt'), 'a\nb');
    const stats = await gitFileStats(repo, 'no-eol.txt');
    assert.ok(stats);
    assert.equal(stats.additions, 2);
  });

  it('reports an empty untracked file with zero additions', async (t) => {
    if (!hasGit()) {
      t.skip('git not available');
      return;
    }
    const { gitFileStats } = await import('../src/git/headContent');
    fs.writeFileSync(path.join(repo, 'empty.txt'), '');
    const stats = await gitFileStats(repo, 'empty.txt');
    assert.ok(stats);
    assert.equal(stats.additions, 0);
  });

  it('leaves additions undefined for an untracked binary file', async (t) => {
    if (!hasGit()) {
      t.skip('git not available');
      return;
    }
    const { gitFileStats } = await import('../src/git/headContent');
    fs.writeFileSync(path.join(repo, 'binary.bin'), Buffer.from([0x41, 0x00, 0x42, 0x0a]));
    const stats = await gitFileStats(repo, 'binary.bin');
    assert.ok(stats);
    assert.equal(stats.status, 'A');
    assert.equal(stats.additions, undefined);
  });

  it('parses Chinese and space paths exactly (never C-quoted octal)', async (t) => {
    if (!hasGit()) {
      t.skip('git not available');
      return;
    }
    const { gitFileStats } = await import('../src/git/headContent');
    // Tracked modifications with non-ASCII / whitespace in the name.
    for (const name of ['中文.txt', 'with space.txt']) {
      fs.writeFileSync(path.join(repo, name), 'line1\nline2\nline3\n');
    }
    git(repo, 'add', '.');
    git(repo, 'commit', '-m', 'names with special chars');
    for (const name of ['中文.txt', 'with space.txt']) {
      fs.writeFileSync(path.join(repo, name), 'line1\nline2\nline3\nline4\n');
      const stats = await gitFileStats(repo, name);
      assert.ok(stats, `modified "${name}" is detected`);
      assert.equal(stats.status, 'M');
      assert.equal(stats.additions, 1);
      fs.writeFileSync(path.join(repo, name), 'line1\nline2\nline3\n');
    }
    // New files with non-ASCII / spaces must also be reported as added.
    for (const name of ['new中文.txt', 'new space.txt']) {
      fs.writeFileSync(path.join(repo, name), 'a\nb\n');
      const stats = await gitFileStats(repo, name);
      assert.ok(stats, `new "${name}" is detected`);
      assert.equal(stats.status, 'A');
      assert.equal(stats.additions, 2);
    }
  });
});
