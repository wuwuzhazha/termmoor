/**
 * Native diff support: open `HEAD ↔ Working Tree` in VS Code's built-in diff
 * editor for a file a terminal command changed.
 *
 * The left side is served by a `TextDocumentContentProvider` on a private
 * scheme that shells out to `git show HEAD:<rel>` inside the owning workspace
 * folder. A file that is new (untracked, so absent from HEAD) yields empty
 * content, which is exactly how git GUIs render "added file" diffs.
 */

import { spawn } from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import * as vscode from 'vscode';

export const HEAD_SCHEME = 'termmoor-head';

const GIT_TIMEOUT_MS = 10_000;
const GIT_PROBE_TIMEOUT_MS = 5_000;
const GIT_MAX_BUFFER = 16 * 1024 * 1024;

export interface HeadDiffTarget {
  /** Absolute working-tree path (right side of the diff). */
  abs: string;
  /** Workspace folder root the diff runs in. */
  folder: string;
  /** Workspace-relative path used for `git show` and the diff title. */
  path: string;
  /**
   * Path whose HEAD blob is the diff's left side. For a rename/copy this is the
   * old path; when absent it defaults to {@link path}.
   */
  headPath?: string;
}

/**
 * Strip a leading `<workspace-folder-name>/` segment that VS Code's
 * `asRelativePath(uri, true)` prepends in multi-root workspaces. Git commands
 * run relative to the folder root, so that segment must never reach git or the
 * working-tree read. Works for both `/` and `\` separators.
 */
export function normalizeRel(folder: string, rel: string): string {
  const normalized = rel.replace(/\\/g, '/');
  const base = path.basename(folder.replace(/[\\/]+$/, '')).replace(/\\/g, '/');
  if (!base) {
    return normalized;
  }
  const prefix = `${base}/`;
  return normalized.startsWith(prefix) ? normalized.slice(prefix.length) : normalized;
}

/**
 * Fallback install locations for GUI extension hosts whose PATH lacks git
 * (very common: GUI apps inherit only system/user PATH, while git often ships
 * with Git Bash or a portable install). Checked after the registry.
 */
const COMMON_GIT_LOCATIONS = [
  'C:\\Program Files\\Git\\cmd\\git.exe',
  'C:\\Program Files (x86)\\Git\\cmd\\git.exe',
  'C:\\msys64\\mingw64\\bin\\git.exe',
  'C:\\Git\\cmd\\git.exe'
];

let gitBinaryPromise: Promise<string | undefined> | undefined;

/** One `git --version` spawn; resolves false on error, non-zero, or timeout. */
async function probeGit(binary: string): Promise<boolean> {
  return await new Promise((resolve) => {
    let settled = false;
    const done = (value: boolean): void => {
      if (!settled) {
        settled = true;
        resolve(value);
      }
    };
    try {
      const child = spawn(binary, ['--version'], { windowsHide: true });
      child.on('error', () => done(false));
      child.on('close', (code) => done(code === 0));
      // A wedged PATH entry must not hang the provider forever.
      setTimeout(() => {
        done(false);
        child.kill();
      }, GIT_PROBE_TIMEOUT_MS);
    } catch {
      done(false);
    }
  });
}

/**
 * Git for Windows records its install root even when the user declined
 * "add to PATH"; `reg.exe` itself always lives on PATH.
 */
async function gitFromRegistry(hive: 'HKCU' | 'HKLM'): Promise<string | undefined> {
  return await new Promise((resolve) => {
    let out = '';
    let child: ReturnType<typeof spawn>;
    try {
      child = spawn('reg', ['query', `${hive}\\Software\\GitForWindows`, '/v', 'InstallPath'], {
        windowsHide: true
      });
    } catch {
      resolve(undefined);
      return;
    }
    child.stdout?.on('data', (chunk: Buffer) => {
      out += chunk.toString('utf8');
    });
    child.on('error', () => resolve(undefined));
    child.on('close', (code) => {
      const match = code === 0 ? out.match(/InstallPath\s+REG_SZ\s+(.*)/i) : undefined;
      const dir = match?.[1]?.trim();
      const candidate = dir ? path.join(dir, 'cmd', 'git.exe') : undefined;
      resolve(candidate && fs.existsSync(candidate) ? candidate : undefined);
    });
    setTimeout(() => {
      resolve(undefined);
      child.kill();
    }, GIT_PROBE_TIMEOUT_MS);
  });
}

/**
 * Resolve a spawnable git executable. Order: the user's explicit
 * `agentTerminal.terminal.gitPath`, then PATH, then the Git for Windows
 * registry entry, then common install locations. Cached per process — the
 * first call wins, so the provider passes its config value on first arm.
 */
export function resolveGitBinary(explicit?: string): Promise<string | undefined> {
  gitBinaryPromise ??= (async () => {
    const candidates: string[] = [];
    if (explicit && explicit.trim()) {
      candidates.push(explicit.trim());
    }
    candidates.push('git');
    if (process.platform === 'win32') {
      for (const hive of ['HKCU', 'HKLM'] as const) {
        const fromRegistry = await gitFromRegistry(hive);
        if (fromRegistry) {
          candidates.push(fromRegistry);
        }
      }
      candidates.push(...COMMON_GIT_LOCATIONS);
      const localAppData = process.env.LOCALAPPDATA;
      if (localAppData) {
        candidates.push(path.join(localAppData, 'Programs', 'Git', 'cmd', 'git.exe'));
      }
      const home = os.homedir();
      candidates.push(
        path.join(home, 'scoop', 'apps', 'git', 'current', 'cmd', 'git.exe'),
        path.join(home, 'scoop', 'shims', 'git.exe')
      );
    }
    for (const candidate of candidates) {
      // Bare PATH candidates must reach spawn; absolute ones are pre-checked
      // so dead guesses never cost a process.
      if (path.isAbsolute(candidate) && !fs.existsSync(candidate)) {
        continue;
      }
      if (await probeGit(candidate)) {
        return candidate;
      }
    }
    return undefined;
  })();
  return gitBinaryPromise;
}

/** Whether a spawnable git was found (see {@link resolveGitBinary}). */
export async function isGitAvailable(explicit?: string): Promise<boolean> {
  return (await resolveGitBinary(explicit)) !== undefined;
}

/**
 * `git show HEAD:<rel>` inside `folder`. Any failure (no git found, not a
 * repository, file untracked or deleted from HEAD, binary oddities) degrades
 * to empty content instead of rejecting, so the diff editor always opens with
 * the file.
 */
export async function gitShowHeadFile(folder: string, rel: string): Promise<string> {
  const git = await resolveGitBinary();
  if (!git) {
    return '';
  }
  const gitRel = normalizeRel(folder, rel);
  return await new Promise((resolve) => {
    let settled = false;
    const done = (value: string): void => {
      if (!settled) {
        settled = true;
        resolve(value);
      }
    };
    let stdout = '';
    let child: ReturnType<typeof spawn>;
    try {
      child = spawn(git, ['show', `HEAD:${gitRel}`], { cwd: folder, windowsHide: true });
    } catch {
      done('');
      return;
    }
    child.stdout?.on('data', (chunk: Buffer) => {
      stdout += chunk.toString('utf8');
      if (stdout.length > GIT_MAX_BUFFER) {
        done('');
        child.kill();
      }
    });
    child.on('error', () => done(''));
    child.on('close', () => done(stdout));
    setTimeout(() => {
      done('');
      child.kill();
    }, GIT_TIMEOUT_MS);
  });
}

/** One row's SCM decoration, matching the Source Control panel's rendering. */
export interface FileChangeStats {
  /** `M` modified, `A` added/untracked, `D` deleted, `C` copied/renamed. */
  status: 'M' | 'A' | 'D' | 'C';
  /** Lines added vs HEAD, or `undefined` when git cannot say (binary/new). */
  additions?: number;
  /** Lines removed vs HEAD, or `undefined` when git cannot say. */
  deletions?: number;
  /**
   * Old path of a rename/copy — the blob on the diff's HEAD (left) side. When
   * absent, the diff uses {@link FileChangeStats} owner's `path`.
   */
  headPath?: string;
}

/**
 * Run `git status --porcelain -z` and `git diff HEAD --numstat -z` in `folder`,
 * then look up `rel` in both. `-z` (with `core.quotePath=false`) makes git emit
 * raw, NUL-delimited paths — never C-quoted octal escapes — so Chinese names,
 * spaces and tabs parse exactly. Porcelain's two-letter XY code is collapsed
 * to a single SCM status (`??`/`A` → added, `D` → deleted, `R`/`C` → copied,
 * else modified). Numstat yields `+N -M` against HEAD (so staged changes count
 * too); a new/untracked file has no HEAD side so git reports `- -`, surfaced as
 * `undefined` so the UI can omit the counters. Returns `null` when the file is
 * clean relative to HEAD — a modification that was reverted is no change.
 *
 * In multi-root workspaces the caller may pass a rel that still carries the
 * workspace-folder name as its first segment (`myproj/src/a.ts`); that prefix
 * is stripped via {@link normalizeRel} before any git query or disk read.
 */
export async function gitFileStats(folder: string, rel: string): Promise<FileChangeStats | null> {
  const git = await resolveGitBinary();
  if (!git) {
    // Git unavailable: keep the row as modified rather than dropping it.
    return { status: 'M' };
  }
  const gitRel = normalizeRel(folder, rel);

  const run = (args: string[]): Promise<string> =>
    new Promise((resolve) => {
      let settled = false;
      const done = (value: string): void => {
        if (!settled) {
          settled = true;
          resolve(value);
        }
      };
      let out = '';
      let child: ReturnType<typeof spawn>;
      try {
        child = spawn(git, args, { cwd: folder, windowsHide: true });
      } catch {
        done('');
        return;
      }
      child.stdout?.on('data', (chunk: Buffer) => {
        out += chunk.toString('utf8');
        if (out.length > GIT_MAX_BUFFER) {
          done('');
          child.kill();
        }
      });
      child.on('error', () => done(''));
      child.on('close', () => done(out));
      setTimeout(() => {
        done('');
        child.kill();
      }, GIT_TIMEOUT_MS);
    });

  // Full status is needed so a rename shows `R ` (a path-limited query would
  // report the new path as `A`). -z keeps paths raw and exact. A path can appear
  // more than once: a staged delete followed by a re-created file yields
  // `D  f\0?? f\0`, which must be read as a modification, not a deletion.
  const statusOut = await run(['-c', 'core.quotePath=false', 'status', '--porcelain', '-z']);
  const statusRecords = statusOut.split('\0');
  const codes = new Set<string>();
  let renameOldPath: string | undefined;
  for (let i = 0; i < statusRecords.length; i += 1) {
    const record = statusRecords[i];
    if (record.slice(3) !== gitRel) {
      continue;
    }
    const recordCodes = new Set<string>();
    for (const char of record.slice(0, 2)) {
      if (char !== ' ') {
        recordCodes.add(char);
        codes.add(char);
      }
    }
    // For a rename/copy, porcelain -z stores the old path as the record right
    // after the new one. Querying numstat with both paths yields the true `0 0`
    // rename counts (querying only the new path would report it as an add).
    if ((recordCodes.has('R') || recordCodes.has('C')) && statusRecords[i + 1]) {
      renameOldPath = statusRecords[i + 1];
    }
  }
  const numstatPaths = renameOldPath ? [renameOldPath, gitRel] : [gitRel];
  const numstatOut = await run([
    '-c',
    'core.quotePath=false',
    'diff',
    'HEAD',
    '--numstat',
    '-z',
    '--',
    ...numstatPaths
  ]);

  // Numstat -z emits `added\tdeleted\tpath\0` (or `- -` for binary/untracked).
  // For a rename it is `0\t0\t\0<old>\0<new>\0`; the empty path field means the
  // next two records hold old and new paths. Split off the first two tab fields
  // and compare the remainder verbatim so a tab in the name cannot confuse it.
  let additions: number | undefined;
  let deletions: number | undefined;
  let numstatFound = false;
  const numstatRecords = numstatOut.split('\0');
  for (let i = 0; i < numstatRecords.length; i += 1) {
    const record = numstatRecords[i];
    if (!record) {
      continue;
    }
    const first = record.indexOf('\t');
    const second = first < 0 ? -1 : record.indexOf('\t', first + 1);
    if (second < 0) {
      continue;
    }
    let pathField = record.slice(second + 1);
    const left = record.slice(0, first);
    const right = record.slice(first + 1, second);
    if (!pathField) {
      pathField = numstatRecords[i + 2] ?? '';
    }
    if (pathField !== gitRel) {
      continue;
    }
    numstatFound = true;
    if (/^\d+$/.test(left)) {
      additions = Number(left);
    }
    if (/^\d+$/.test(right)) {
      deletions = Number(right);
    }
    break;
  }

  // No porcelain entry and no HEAD diff means the file is back to its committed
  // state. A reverted modification is not a change: drop it from the list.
  if (codes.size === 0 && !numstatFound) {
    return null;
  }

  // A staged delete + re-created file has both `D` and `??`/`A`: the worktree
  // has content, so it is a modification (M), not a deletion. Conflict codes
  // (`U`) stay folded into the protocol's M/A set; numstat still supplies the
  // real counts.
  const deleteAndRecreate = codes.has('D') && (codes.has('?') || codes.has('A'));
  let status: FileChangeStats['status'] = 'M';
  if (deleteAndRecreate) {
    status = 'M';
  } else if (codes.has('?') || codes.has('A')) {
    status = 'A';
  } else if (codes.has('D')) {
    status = 'D';
  } else if (codes.has('R') || codes.has('C')) {
    status = 'C';
  }
  // An untracked file's whole body is an addition: count its lines so the row
  // still shows a +N rather than an empty counter. Binary files (NUL bytes)
  // keep additions undefined.
  if (status === 'A' && additions === undefined) {
    try {
      const abs = path.join(folder, gitRel);
      const body = await fs.promises.readFile(abs);
      additions = countTextLines(body);
    } catch {
      // Leave undefined.
    }
  }

  return { status, additions, deletions, headPath: renameOldPath };
}

/**
 * Count the lines of a text file, preserving empty lines in the middle and the
 * correct result for a file without a trailing newline. Returns `undefined`
 * for binary content (a NUL byte). An empty file is zero lines.
 */
function countTextLines(buffer: Buffer): number | undefined {
  if (buffer.includes(0)) {
    return undefined;
  }
  if (buffer.length === 0) {
    return 0;
  }
  const lines = buffer.toString('utf8').split(/\r\n|\r|\n/);
  // A trailing newline produces one empty element; drop only that one.
  if (lines.length > 0 && lines[lines.length - 1] === '') {
    lines.pop();
  }
  return lines.length;
}

export class HeadContentProvider implements vscode.TextDocumentContentProvider {
  async provideTextDocumentContent(uri: vscode.Uri): Promise<string> {
    const query = new URLSearchParams(uri.query);
    const folder = query.get('folder') ?? '';
    const rel = query.get('path') ?? '';
    if (!folder || !rel) {
      return '';
    }
    return await gitShowHeadFile(folder, rel);
  }
}

/** Build the left-side URI the content provider serves. */
export function headDiffUri(target: HeadDiffTarget): vscode.Uri {
  // For a rename/copy the HEAD blob lives at the old path; otherwise the file's
  // own path is used (untracked files simply yield empty content).
  const headPath = target.headPath ?? target.path;
  const params = new URLSearchParams({ folder: target.folder, path: headPath });
  return vscode.Uri.parse(`${HEAD_SCHEME}://head/${encodeURIComponent(headPath)}?${params}`);
}

/** Open the native `HEAD ↔ Working Tree` diff for one changed file. */
export async function openHeadDiff(target: HeadDiffTarget): Promise<void> {
  await vscode.commands.executeCommand(
    'vscode.diff',
    headDiffUri(target),
    vscode.Uri.file(target.abs),
    `${target.path} (HEAD ↔ Working Tree)`
  );
}
