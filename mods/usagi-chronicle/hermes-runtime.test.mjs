import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const src = readFileSync(new URL('./main.js', import.meta.url), 'utf8');
const view = src.replace(/^import .*;\n/gm, '').replace('export default class ', 'class ');
const load = new Function('View', 'exec', 'settings', 'appHome', 'readTextFile', 'home', 'window',
  `const ROSTER = [];\n${view}\nreturn { UsagiChronicle, runHelper, eventText, FILTERS, linkHermesTurns, withHermesStartPreviews };`);

test('Chronicle lets Herdr translate cwd before running a relative helper inside WSL', async () => {
  const calls = [];
  const host = 'D:\\Usagi mod files';
  const { runHelper: run } = load(class {}, async (...args) => calls.push(args), () => ({wsl:'Fixture distro'}),
    () => host, () => null, () => '/home/fixture', () => ({platform:'windows'}));
  await run('hermes_events.py', ['~/custom/core'], 28000);
  assert.deepEqual(calls, [['python3', ['-X', 'utf8', './mods/usagi-chronicle/hermes_events.py', '~/custom/core'],
    {timeout:28000, cwd:host}]]);
});

test('Chronicle leaves native Windows paths and interpreter alone', async () => {
  const calls = [];
  const { runHelper: run } = load(class {}, async (...args) => calls.push(args),
    () => ({}), () => 'C:\\Herdr', () => null, () => 'C:\\User', () => ({platform:'windows'}));
  await run('chronicle.py', ['{}'], 60000);
  assert.deepEqual(calls, [['python', ['-X', 'utf8', 'C:\\Herdr/mods/usagi-chronicle/chronicle.py', '{}'], {timeout:60000}]]);
});

test('Hermes rows remain identifiable within shared activity groups', () => {
  const { eventText, FILTERS } = load(class {});
  const help = { source: 'hermes', kind: 'help', reason: 'permission', text: 'Hermes is waiting for input' };
  const done = { source: 'hermes', kind: 'done', duration_ms: 134000, text: 'Hermes finished a turn' };
  assert.deepEqual(FILTERS.map(({ id }) => id), ['all', 'quests', 'trouble', 'loot']);
  assert.deepEqual(FILTERS.filter(f => f.has(help)).map(f => f.id), ['all', 'trouble']);
  assert.deepEqual(FILTERS.filter(f => f.has(done)).map(f => f.id), ['all', 'quests']);
  assert.equal(eventText(help, false), 'Hermes is waiting for approval');
  assert.match(eventText({ ...help, reason: 'PRIVATE' }, true), /^Hermes .*输入$/);
  assert.equal(eventText(done, false), 'Quest complete · 2m 14s');
  assert.equal(eventText({ ...done, duration_ms: undefined }, false), 'Quest complete');
  assert.equal(eventText({ source: 'hermes', kind: 'start', text: 'Hermes started a turn' }, true), '任务开始');
  assert.equal(eventText({ kind: 'done', text: 'Quest complete' }, false), 'Quest complete');
});

test('successive readers can finish a long turn without guessing from a snapshot', () => {
  const { linkHermesTurns } = load(class {});
  const seen = new Map();
  const event = (t, at, kind, from_status) => ({ t, at, kind, from_status, state: kind === 'active' ? 'working' : undefined });
  linkHermesTurns(seen, [event('t2', 1000, 'start'), event('other/t2', 2000, 'start')]);
  assert.equal(linkHermesTurns(seen, [event('t2', 12000, 'help', ['working', 1000])]).length, 1);
  assert.deepEqual(linkHermesTurns(seen, [event('t2', 25000, 'active', ['blocked', 12000])]), []);
  assert.deepEqual(linkHermesTurns(seen, [event('t2', 1000, 'start'), event('t2', 12000, 'help', ['working', 1000])]), []);
  const [done, missing, wrongHost] = linkHermesTurns(seen, [event('t2', 44000, 'done', ['working', 25000]),
    event('t2', 50000, 'done', ['working', 49000]), event('other/t2', 49000, 'done', ['working', 1000])]);
  assert.equal(done.duration_ms, 43000);
  assert.equal(missing.duration_ms, undefined);
  assert.equal(wrongHost.duration_ms, undefined);
});

test('captures are applied in launch order even when a later reader exits early', async () => {
  const { UsagiChronicle } = load(class {});
  const watch = new UsagiChronicle();
  watch.alive = true;
  watch.hermesTurns = new Map();
  watch.hermesEvents = [];
  watch.tick = () => {};
  let finishFirst;
  watch.acceptHermesCapture(new Promise(resolve => { finishFirst = resolve; }), {});
  const all = watch.acceptHermesCapture(Promise.resolve([{ t: 't2', at: 41000, kind: 'done', from_status: ['working', 1000] }]), {});
  await Promise.resolve();
  assert.deepEqual(watch.hermesEvents, []);
  finishFirst([{ t: 't2', at: 1000, kind: 'start' }]);
  await all;
  assert.deepEqual(watch.hermesEvents.map(e => [e.kind, e.duration_ms]), [['start', undefined], ['done', 40000]]);
});

test('Hermes journal details stay in the existing groups and work without previews', () => {
  const { eventText, FILTERS } = load(class {});
  const event = {source:'hermes', kind:'done', text:'Hermes finished a turn', duration_ms:12000,
    outcomes:{edits:2, tests_ok:1, passed:18, builds_failed:1}};
  assert.equal(eventText(event, false), 'Quest complete · 2 edits · 1 test run passed (18 passed) · 1 build failed · 12s');
  assert.deepEqual(FILTERS.filter(f => f.has(event)).map(f => f.id), ['all', 'quests', 'trouble']);
  assert.equal(eventText({...event, outcomes:{}, prompt:'Please run tests', reply:'All clear'}, false),
    'All clear · 12s');
  assert.equal(eventText({...event, reply:'All clear'}, false),
    'All clear · 2 edits · 1 test run passed (18 passed) · 1 build failed · 12s');
});

test('the existing start row displays the opt-in prompt from the exact completed turn', () => {
  const { eventText, withHermesStartPreviews } = load(class {});
  const start = {source:'hermes', kind:'start', t:'t2', at:1000, text:'Hermes started a turn'};
  const done = {source:'hermes', kind:'done', t:'t2', at:2000, duration_ms:1000, prompt:'Run the tests', reply:'All clear'};
  const other = [{...start, t:'remote/t2'}, {...start, at:1200}, {...start, source:'codex', text:'Codex prompt'}];
  const [end, begin, remote, later, codex] = withHermesStartPreviews([done, start, ...other]);
  assert.deepEqual([end, remote, later, codex], [done, ...other]);
  assert.equal(eventText(begin, false), 'Run the tests');
  assert.equal(eventText(start, false), 'Quest started');
  assert.deepEqual(withHermesStartPreviews([done, start, {...start, id:'another'}])[1], start);
  assert.deepEqual(withHermesStartPreviews([done, {...done, at:2200, duration_ms:1200}, start])[2], start);
  assert.deepEqual(withHermesStartPreviews([{...done, duration_ms:undefined}, start])[1], start);
});

test('a buffered turn keeps its original binding only if it matches through settlement', () => {
  const { linkHermesTurns } = load(class {});
  const token = 'summary-' + 'a'.repeat(32);
  const start = {t:'t2', at:1000, kind:'start', detail:token};
  const done = {t:'t2', at:2000, kind:'done', from_status:['working', 1000], detail:token};
  const [first, finish] = linkHermesTurns(new Map(), [{...start}, {...done}]);
  assert.equal(first.detail, undefined);
  assert.equal(finish.detail, token);
  const [, replaced] = linkHermesTurns(new Map(), [{...start}, {...done, detail:'summary-'+'b'.repeat(32)}]);
  assert.equal(replaced.detail, undefined);
  const [, missing] = linkHermesTurns(new Map(), [{...start, detail:undefined}, {...done}]);
  assert.equal(missing.detail, undefined);
  const [, , blocked] = linkHermesTurns(new Map(), [{...start}, {t:'t2', at:1500, kind:'help', from_status:['working',1000]},
    {...done, from_status:['blocked',1500]}]);
  assert.equal(blocked.detail, undefined);
  const [,, next] = linkHermesTurns(new Map(), [{...start}, {...done}, {...start, at:3000}]);
  assert.equal(next.kind, 'start');
});
