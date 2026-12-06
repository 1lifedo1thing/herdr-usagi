import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';

// Exercise the real grouped render and click handlers without connecting to Herdr.
const source = readFileSync(new URL('./main.js', import.meta.url), 'utf8');
const start = source.indexOf('  grouped(t, collapsed, single, width, ctx = null) {');
const end = source.indexOf('\n  tailParts(', start);
assert.ok(start >= 0 && end > start);

function buttons(focusedMachine, localRows = []) {
  const handlers = new Map();
  const destinations = [];
  const rows = [...localRows, { w: { id: 'remote-space', machine: 'test-remote' } }];
  const connected = [{ name: 'test-remote', state: 'connected', layout: 'ready' }];
  const element = () => {
    let id;
    const el = new Proxy({}, { get: (_, key) => {
      if (key === 'id') return (value) => { id = value; return el; };
      if (key === 'on_click') return (handler) => { handlers.set(id, handler); return el; };
      if (key === 'when') return (cond, fn) => cond ? fn(el) : el;
      return () => el;
    } });
    return el;
  };
  const grouped = runInNewContext(`({${source.slice(start, end)}}).grouped`, {
    div: element, h_flex: element, svg: element, ICON: (x) => x, uiFont: (x) => x,
    machines: () => connected, rowHeight: () => 20,
    run: (command, opts) => {
      assert.equal(command, 'space.new');
      // Documented Herdr click semantics: omitted machine follows focus, empty is local.
      destinations.push((opts.machine ?? focusedMachine) || 'local');
    },
  });
  grouped.call({ ordered: () => rows, row: element, machines: connected, shown: new Set(rows.map(({ w }) => w.id)), folded: new Set() }, {}, false, false, 300, { sp: rows.map(({ w }) => w), zh: false });
  return (id) => {
    const handler = handlers.get(id);
    assert.ok(handler, `missing ${id}`);
    handler(null, { stop_propagation() {} });
    return destinations.at(-1);
  };
}

for (const id of ['machine-add-local', 'machine-new-local']) {
  test(`${id} creates the first local space even with remote focus`, () => {
    assert.equal(buttons('test-remote')(id), 'local');
  });
}

test('the local + ignores remote focus even when a local space exists', () => {
  assert.equal(buttons('test-remote', [{ w: { id: 'local-space' } }])('machine-add-local'), 'local');
});

test('the remote + still targets its named machine when a local space is focused', () => {
  assert.equal(buttons(null)('machine-add-test-remote'), 'test-remote');
});
