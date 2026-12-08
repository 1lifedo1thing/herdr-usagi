import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

// Execute the real view methods with only Herdr's host globals replaced.
const src = readFileSync(new URL('./main.js', import.meta.url), 'utf8')
  .replace(/^import .*;\n/gm, '')
  .replace('export default class UsagiHelp', 'class UsagiHelp');
const make = new Function('View', 'agents', 'panes', 'terminals', 'hc', 'exec', 'checking', 'shared',
  'spaces', 'appHome', 'home', 'window', `${src}\nreturn UsagiHelp;`);

function view(reports = []) {
  const calls = [];
  const rows = [
    { address: 't2', app: 'hermes', status: 'blocked', seq: 1 },
    { address: 'farside/t2', app: 'hermes', status: 'blocked', seq: 2 },
    { address: 't3', app: 'codex', status: 'blocked', seq: 3 },
  ];
  const rpc = async (args) => { calls.push(args); return { code: 0, stdout: 'ordinary output' }; };
  const UsagiHelp = make(class {}, () => rows, () => [], () => reports, rpc, rpc, () => false, () => null,
    () => [], () => '/herdr', () => '/home/test', () => ({ platform: 'linux' }));
  const board = new UsagiHelp();
  board.metaLoading = new Set();
  board.metas = {};
  board.reads = {};
  board.alive = true;
  const cx = { spawn: (f) => f(cx), notify() {} };
  return { rows, board, calls, cx };
}

test('blocked Hermes agents use the existing queue and leave it on resolution', () => {
  const { board, rows } = view();
  assert.deepEqual(board.queue(), ['t2', 'farside/t2', 't3']);
  rows[1].status = 'working';
  assert.deepEqual(board.queue(), ['t2', 't3']);
});

test('Hermes displays only the current blocked reason for the exact terminal', () => {
  const reports = [
    { address: 't2', state: 'live', report: { app: 'hermes', state: 'blocked', kind: 'auth', msg: 'PRIVATE' } },
    { address: 'farside/t2', state: 'live', report: { app: 'hermes', state: 'blocked', kind: 'permission' } },
  ];
  const { board, calls } = view(reports);
  assert.match(board.hermesPrompt('t2', 'en'), /authentication/i);
  assert.match(board.hermesPrompt('farside/t2', 'en'), /approval/i);
  reports[1].report.kind = 'question';
  assert.match(board.hermesPrompt('farside/t2', 'en'), /question/i);
  reports[0].report.kind = 'PRIVATE';
  reports[1].report.state = 'working';
  assert.match(board.hermesPrompt('t2', 'en'), /waiting for input/i);
  assert.match(board.hermesPrompt('farside/t2', 'en'), /waiting for input/i);
  assert.deepEqual(calls, []);
});

test('local and remote Hermes cards do not read metadata or screens or send keys', async () => {
  const { board, calls, cx } = view();
  for (const address of ['t2', 'farside/t2']) {
    board.current = address;
    board.fetchSessionMeta(cx, address);
    board.read(cx, address);
    await board.screen(address);
    await board.send(address, ['enter']);
    board.sendReply(cx);
    board.copySessionId(cx);
    board.copyLog('json', cx);
  }
  assert.deepEqual(calls, []);
  await board.screen('t3');
  assert.deepEqual(calls, [['read', 't3', '--lines', '160']]);
});

test('switching from a reply to Hermes restores board focus and disables choice shortcuts', () => {
  const { board, rows, calls, cx } = view();
  rows[1].app = null;
  rows[1].program = { key: 'hermes' };
  board.current = 't3';
  board.replyFocused = true;
  board.replyDrafts = {};
  board.replyInput = { content: () => 'saved draft', blur: () => calls.push('blur'), set_value() {} };
  board.syncReplyFlags = () => {};
  board.handle = { focus: () => calls.push('focus'), is_focused: () => true };
  board.isHookOnly = () => false;
  board.goTo = (addr) => calls.push(addr);
  board.switchTarget('farside/t2', cx);
  assert.equal(board.replyFocused, false);
  assert.equal(board.replyDrafts.t3, 'saved draft');
  board.reads[board.current] = { ask: { options: [{ n: 1 }] } };
  board.press('1', {}, cx);
  board.press('enter', {}, cx);
  assert.deepEqual(calls, ['blur', 'focus', 'farside/t2']);
});
