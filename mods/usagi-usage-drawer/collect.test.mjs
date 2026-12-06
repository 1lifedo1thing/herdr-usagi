import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';

const sqlite = existsSync('/usr/bin/sqlite3') ? '/usr/bin/sqlite3' : 'sqlite3';
let hasSqlite = true;
try { execFileSync(sqlite, ['-version']); } catch { hasSqlite = false; }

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
      encoding: 'utf8', env: { ...process.env, HOME: home, USERPROFILE: home, HERDR_SESSIONS_DIR: path.join(home, 'cache'), CODEX_HOME: path.join(home, 'codex') },
    }));
    assert.ok(data.apps.includes('antigravity'));
    assert.equal(data.records.length, 1);
    assert.equal(existsSync(`${db}-shm`), false, 'the usage reader must not leave a sidecar');
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});
