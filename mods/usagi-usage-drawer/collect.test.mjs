import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';

const sqlite = existsSync('/usr/bin/sqlite3') ? '/usr/bin/sqlite3' : 'sqlite3';
let hasSqlite = true;
try { execFileSync(sqlite, ['-version']); } catch { hasSqlite = false; }

test('Hermes imports dated local calls, without counting other log traffic or guessing cost', { skip: !hasSqlite }, () => {
  const home = mkdtempSync(path.join(os.tmpdir(), 'usagi-hermes-usage-'));
  try {
    const profile = path.join(home, 'profile #1');
    const logs = path.join(profile, 'logs');
    mkdirSync(logs, { recursive: true });
    execFileSync(sqlite, [path.join(profile, 'state.db'), `create table sessions (id text, source text);
      insert into sessions values ('fixture-local', 'cli'), ('fixture-remote', 'telegram');`]);
    const env = { ...process.env, HOME: home, USERPROFILE: home, HERMES_HOME: profile,
      HERDR_SESSIONS_DIR: path.join(home, 'cache'), CODEX_HOME: path.join(home, 'codex'), TZ: 'UTC' };
    const collect = (...args) => JSON.parse(execFileSync(process.execPath,
      [fileURLToPath(new URL('./collect.mjs', import.meta.url)), ...args], { encoding: 'utf8', env }));
    const line = (sid, n, tail) => `2026-10-12 14:01:02,250 INFO [${sid}] agent.conversation_loop: API call #${n}: model=test-model provider=test-route ${tail}`;
    const tokens = 'in=100 out=12 total=112 latency=1.2s cache=40/100 (40%) write=15 id=PRIVATE upstream=PRIVATE';
    const active = path.join(logs, 'agent.log');
    writeFileSync(active, [line('fixture-local', 1, tokens), line('fixture-remote', 2, tokens),
      line('fixture-missing', 3, tokens), line('fixture-local', 4, 'in=? out=? total=? latency=1.2s usage=unavailable'),
      `2026-10-12 14:02:02,250 INFO [fixture-local] bogus.logger: ${line('fixture-local', 5, tokens)}`,
      line('fixture-local', 8, tokens.replace('cache=40/100', 'cache=40/140')),
      line('fixture-local', 9, 'in=0 out=0 total=0 latency=0.2s'),
      line('fixture-local', 10, tokens).replace('2026-10-12', '1969-10-12'),
      line('fixture-local', 6, tokens)].join('\n')); // last line has not finished writing
    const packed = collect();
    assert.deepEqual(packed.apps, ['hermes']);
    assert.deepEqual(packed.providers, ['test-route']);
    assert.deepEqual(packed.models, ['test-model']);
    const expected = [Date.UTC(2026, 9, 12, 14, 1, 2) / 1000, 0, 0, 0, 45, 12, 15, 40, null, 1200, ''];
    assert.deepEqual(packed.records, [expected]);
    assert.doesNotMatch(JSON.stringify(packed), /PRIVATE|fixture-local|fixture-remote/);
    assert.deepEqual(collect('--fast').records, [], 'the shared fast cache does not hold Hermes data');
    const hook = path.join(home, 'rotate.cjs');
    writeFileSync(hook, `const fs = require('node:fs');
      const file = ${JSON.stringify(active)};
      const open = fs.openSync;
      fs.openSync = function (name, ...args) {
        if (name === file) {
          fs.openSync = open;
          fs.renameSync(file, file + '.1');
          try { return open(name, ...args); }
          finally { fs.writeFileSync(file, ${JSON.stringify(`${line('fixture-local', 7, tokens.replace('latency=1.2s', 'latency=0.3s'))}\n`)}); }
        }
        return open(name, ...args);
      };`);
    const rotated = JSON.parse(execFileSync(process.execPath,
      ['--require', hook, fileURLToPath(new URL('./collect.mjs', import.meta.url))], { encoding: 'utf8', env }));
    assert.deepEqual(rotated.records.map(r => r[9]).sort((a, b) => a - b), [300, 1200]);
    assert.equal(collect().records.length, 2);
    env.HERMES_HOME = path.join(home, 'different-profile');
    assert.deepEqual(collect('--fast').records, []);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test('Antigravity usage survives a clean WAL shutdown with no sidecars', { skip: !hasSqlite }, () => {
  const home = mkdtempSync(path.join(os.tmpdir(), 'usagi-usage-test-'));
  try {
    const root = path.join(home, '.gemini', 'antigravity-cli', 'conversations');
    mkdirSync(root, { recursive: true });
    const db = path.join(root, 'fixture #1.db');
    const staged = path.join(home, 'checkpointed.db');
    // Protobuf: trajectory field 2 is a Timestamp(128); generation field 1
    // holds usage (field 4) and model (field 19). No real transcripts needed.
    execFileSync(sqlite, [staged, `pragma journal_mode=wal;
      create table trajectory_metadata_blob (id text, data blob);
      create table steps (idx int, metadata blob);
      create table gen_metadata (idx int, data blob);
      insert into trajectory_metadata_blob values ('main', x'1203088001');
      insert into gen_metadata values (0, x'0a112204100a18059a010867656d696e692d34');
      pragma wal_checkpoint(truncate);`]);
    copyFileSync(staged, db); // Only the checkpointed main file; the real failure has no WAL index.
    assert.equal(existsSync(`${db}-wal`), false);
    const data = JSON.parse(execFileSync(process.execPath, [fileURLToPath(new URL('./collect.mjs', import.meta.url))], {
      encoding: 'utf8', env: { ...process.env, HOME: home, USERPROFILE: home, HERMES_HOME: path.join(home, '.hermes'),
        HERDR_SESSIONS_DIR: path.join(home, 'cache'), CODEX_HOME: path.join(home, 'codex') },
    }));
    assert.ok(data.apps.includes('antigravity'));
    assert.equal(data.records.length, 1);
    assert.equal(existsSync(`${db}-shm`), false, 'the usage reader must not leave a sidecar');
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});
