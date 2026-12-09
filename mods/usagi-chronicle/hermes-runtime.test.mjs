import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const src = readFileSync(new URL('./main.js', import.meta.url), 'utf8');
const view = src.replace(/^import .*;\n/gm, '').replace('export default class ', 'class ');
const load = new Function('View', 'exec', 'settings', 'appHome', 'readTextFile', 'home', 'window', 'h_flex', 'v_flex', 'div', 'shared',
  `const ROSTER = [];\n${view}\nreturn { UsagiChronicle, runHelper, eventText, FILTERS, linkHermesTurns, readLogEvents, visibleLogEvents, followedPrompt };`);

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

test('one log interleaves quests and hides only duplicate status rows while quest logging is enabled', () => {
  const { readLogEvents } = load(class {});
  const followed = (at) => ({ at, kind: 'done', scope: 'conversation', source: 'hermes', conversation: 'aabbcc' });
  const help = {at:3,kind:'help',source:'hermes',t:'t1'};
  const terminalStart = {at:4,kind:'start',source:'hermes',t:'t1'};
  const terminalDone = {at:5,kind:'done',source:'hermes',t:'t1',duration_ms:1000};
  const richOld = {at:6,kind:'done',source:'hermes',t:'t1',prompt:'kept prompt',outcomes:{edits:1}};
  const afterDisable = {at:7,kind:'done',source:'hermes',t:'t1',duration_ms:1000};
  const codex = {...followed(1),source:'codex'};
  const rows = [followed(2), terminalStart, terminalDone, richOld, afterDisable, codex, help];
  const text = rows.map(e => JSON.stringify(e)).join('\n');
  assert.deepEqual(readLogEvents(text, null), [afterDisable, richOld, terminalDone, terminalStart, help, followed(2), codex]);
  assert.deepEqual(readLogEvents(text, 4, 6),
    [afterDisable, richOld, help, {...followed(2)}, codex]);
  assert.deepEqual(readLogEvents(text, 4, 5.5), [afterDisable, richOld, help, {...followed(2)}, codex]);
});

test('Only this space never exposes conversation previews from another space or an unscoped session', () => {
  const { visibleLogEvents, FILTERS } = load(class {});
  const filter = FILTERS[0];
  const current = {scope:'conversation',source:'hermes',kind:'done',space:'Home',prompt:'current'};
  const other = {scope:'conversation',source:'hermes',kind:'done',space:'Work',prompt:'other'};
  const unknown = {scope:'conversation',source:'hermes',kind:'done',prompt:'external'};
  const terminal = {source:'hermes',kind:'help',space:'Work'};
  assert.deepEqual(visibleLogEvents([current,other,unknown,terminal],filter,true,'Home'), [current]);
  assert.deepEqual(visibleLogEvents([current,other,unknown,terminal],filter,false,'Home'), [current,other,unknown,terminal]);
});

test('a followed quest presents its prompt, final reply and duration without inventing a start event', () => {
  const visible = [];
  const node = () => new Proxy({}, { get: (_, key, el) => (...args) => {
    if (key === 'when' && args[0]) args[1](el);
    if (key === 'child' && typeof args[0] === 'string') visible.push(args[0]);
    return el;
  } });
  const { UsagiChronicle, followedPrompt, eventText } = load(class {}, null, null, null, null, null, null, node, node, node, () => null);
  const entry = {scope: 'conversation', source: 'hermes', kind: 'done', prompt: 'Question', reply: 'Answer', duration_ms: 2400, conversation: 'aabbcc123456', at: 1};
  assert.equal(followedPrompt(entry, false), 'Prompt: Question');
  assert.match(eventText(entry, false), /^Answer · /);
  assert.equal(followedPrompt({...entry, scope: 'terminal'}, false), '');
  new UsagiChronicle().row({}, entry, 0, false);
  assert.ok(visible.includes('Prompt: Question'));
  assert.ok(visible.some(text => text.startsWith('Answer · ')));
});
