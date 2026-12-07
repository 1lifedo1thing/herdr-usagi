import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import * as logic from './logic.js';

// Bind only names the view actually imports, so a missing import fails when
// the first loaded session list renders (the initial loading view won't catch it).
const source = readFileSync(new URL('./main.js', import.meta.url), 'utf8');
const imports = [...source.matchAll(/^import \{([^}]+)\} from "([^"]+)";\n/gm)];
const view = source.replace(/^import .*;\n/gm, '').replace('export default class', 'class');
const element = new Proxy({}, { get: () => () => element });
const el = () => element;

for (const agent of ['hermes', 'antigravity']) {
  test(`${agent} History renders after loading and publishes its live-session badge`, () => {
    const state = new Map();
    const writes = [];
    const modules = {
      'gpui-kit': { View: class {}, div: el, svg: el, image: el },
      'gpui-base': { h_flex: el, v_flex: el },
      herdr: {
        agents: () => [], terminals: () => [], layout: () => null, theme: () => ({}),
        checking: () => false, props: () => ({ agent }), shared: (key) => state.get(key),
        setShared: (key, value) => { state.set(key, value); writes.push([key, value]); },
      },
      './logic.js': logic,
    };
    const bindings = imports.flatMap(([, names, mod]) => names.split(',').map((name) => {
      const key = name.trim();
      return [key, modules[mod][key]];
    }));
    const App = new Function(...bindings.map(([name]) => name), `${view}\nreturn UsagiAgentSessions;`)(
      ...bindings.map(([, value]) => value));
    const app = new App();
    app.initialTried = true; // Keep the fixture at the render seam; no disk reads.
    app.sessions = null;
    app.render({});
    assert.deepEqual(writes, []);

    app.sessions = [];
    app.render({});
    app.render({});
    assert.deepEqual(writes, [[`sessions.open.${agent}`, { listed: 0, terminals: [] }]]);
  });
}
