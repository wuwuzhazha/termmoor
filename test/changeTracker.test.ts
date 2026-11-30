import { strict as assert } from 'node:assert';
import { describe, it } from 'node:test';
import { CommandChangeTracker } from '../src/git/changeTracker';

describe('CommandChangeTracker', () => {
  it('collects changed files per running command and hands them back on finish', () => {
    const tracker = new CommandChangeTracker();
    tracker.begin('t1');
    tracker.record('t1', 'E:\\w\\src\\a.ts');
    tracker.record('t1', 'E:\\w\\src\\b.ts');
    tracker.record('t1', 'E:\\w\\src\\a.ts');

    const files = tracker.finish('t1');
    assert.deepEqual(files, ['E:\\w\\src\\a.ts', 'E:\\w\\src\\b.ts'], 'dedup + sorted output');
    assert.equal(tracker.isActive('t1'), false, 'finish clears the tracker');
    assert.equal(tracker.finish('t1').length, 0, 'a second finish is empty');
  });

  it('keeps tabs isolated from each other', () => {
    const tracker = new CommandChangeTracker();
    tracker.begin('t1');
    tracker.begin('t2');
    tracker.record('t1', 'E:\\w\\a.ts');
    tracker.record('t2', 'E:\\w\\b.ts');

    assert.deepEqual(tracker.finish('t1'), ['E:\\w\\a.ts']);
    assert.deepEqual(tracker.finish('t2'), ['E:\\w\\b.ts']);
  });

  it('reclaims a slot left behind by a command that never finished', () => {
    const tracker = new CommandChangeTracker();
    tracker.begin('t1');
    tracker.record('t1', 'E:\\w\\stale.ts');

    // A new command start must not inherit the orphaned file list.
    tracker.begin('t1');
    tracker.record('t1', 'E:\\w\\fresh.ts');

    assert.deepEqual(tracker.finish('t1'), ['E:\\w\\fresh.ts']);
  });

  it('ignores records for tabs that are not mid-command', () => {
    const tracker = new CommandChangeTracker();
    tracker.record('t1', 'E:\\w\\idle.ts');
    assert.equal(tracker.isActive('t1'), false);
    assert.deepEqual(tracker.activeTabIds(), []);
  });

  it('caps one command at MAX_TRACKED_FILES entries', () => {
    const tracker = new CommandChangeTracker();
    tracker.begin('t1');
    for (let index = 0; index < 600; index += 1) {
      tracker.record('t1', `E:\\w\\f${index}.ts`);
    }
    assert.equal(tracker.finish('t1').length, 500);
  });

  it('discard drops an in-flight tracker without returning files', () => {
    const tracker = new CommandChangeTracker();
    tracker.begin('t1');
    tracker.record('t1', 'E:\\w\\a.ts');
    tracker.discard('t1');
    assert.equal(tracker.finish('t1').length, 0);
  });
});
