import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync, readFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { cleanTitle } from './logic.js';

const sqlite = existsSync('/usr/bin/sqlite3') ? '/usr/bin/sqlite3' : 'sqlite3';
let hasSqlite = true;
try { execFileSync(sqlite, ['-version']); } catch { hasSqlite = false; }

test('Hermes History uses only resumable metadata from the configured Hermes home', { skip: !hasSqlite }, () => {
  const home = mkdtempSync(path.join(os.tmpdir(), 'usagi-history-test-'));
  try {
    const hermes = path.join(home, 'named-profile');
    mkdirSync(hermes);
    execFileSync(sqlite, [path.join(hermes, 'state.db'), `
      create table sessions (id text, source text, title text, cwd text, model text, started_at real, last_activity_at real,
        message_count int, archived int, hidden int, parent_session_id text);
      insert into sessions values ('local-new','local','Recent session','/example','my-model',100,300,4,0,0,null),
        ('local-old','cli',null,null,null,200,null,2,0,0,null),
        ('local-child','local','Compression continuation',null,null,400,450,2,0,0,'local-new'),
        ('local-hidden','local','Unlisted',null,null,400,400,2,0,1,null),
        ('local-archived','local','Archived',null,null,400,400,2,1,0,null),
        ('local-empty','local','Empty',null,null,400,400,0,0,0,null),
        ('telegram-private','telegram','Private gateway metadata',null,null,400,400,2,0,0,null);
      create table messages (content text);
      insert into messages values ('PRIVATE_TRANSCRIPT_SENTINEL');`]);
    const output = execFileSync(process.execPath, [fileURLToPath(new URL('./list.mjs', import.meta.url)), '--agent', 'hermes'], {
      encoding: 'utf8', env: { ...process.env, HOME: home, USERPROFILE: home, HERMES_HOME: hermes },
    });
    const { sessions } = JSON.parse(output);
    assert.deepEqual(sessions.map((s) => s.id), ['local-new', 'local-old']);
    assert.equal(sessions[0].updatedAt, 300000);
    assert.equal(sessions[0].title, 'Recent session');
    assert.ok(!output.includes('PRIVATE_') && !output.includes('Private gateway'));
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test('a WAL opened between schema inspection and the session SELECT is read normally', () => {
  const src = readFileSync(new URL('./list.mjs', import.meta.url), 'utf8');
  const body = src.slice(src.indexOf('function listHermes()'), src.indexOf('const LISTERS ='));
  const load = new Function('fs','path','HOME','pathToFileURL','execFileSync','cleanTitle',`${body}\nreturn listHermes();`);
  let wal = false;
  const immutable = [];
  const fs = {
    existsSync: (p) => !p.endsWith('-wal') || wal,
    statSync: () => ({dev:1,ino:1,size:4096,mtimeMs:1,ctimeMs:1}),
  };
  const sqlite = (_bin, args) => {
    const [location, sql] = args.slice(-2);
    const snapshot = location.includes('immutable=1');
    immutable.push(snapshot);
    // The writer starts just as schema inspection hands off to the SELECT.
    if (!sql.startsWith('pragma')) wal = true;
    if (sql.startsWith('pragma')) {
      if (!snapshot) throw Object.assign(new Error('closed WAL database'), {stderr:'unable to open database file'});
      return JSON.stringify(['id','message_count','started_at','source'].map((name) => ({name})));
    }
    return JSON.stringify([{id:snapshot?'stale':'fresh',started_at:1,updated_at:2}]);
  };
  const rows = load(fs,path,'/fixture', (p) => new URL(`file://${p}`),sqlite,cleanTitle);
  assert.deepEqual(immutable,[false,true,false]);
  assert.equal(wal,true);
  assert.deepEqual(rows.map((row) => row.id),['fresh']);
});
