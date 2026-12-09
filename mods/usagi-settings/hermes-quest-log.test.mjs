import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { SETTINGS_STR } from './i18n.js';

const file = readFileSync(new URL('./main.js', import.meta.url), 'utf8');
const body = file.replace(/^import .*;\n/gm, '').replace('export default class', 'class');

test('Hooks has one Hermes Quest Log switch backed by the profile helper, not the legacy preview preference', async () => {
  const buttons = new Map();
  const tips = new Map();
  function element() {
    let id;
    return new Proxy({}, { get: (_, key, node) => (...args) => {
      if (key === 'id') id = args[0];
      if (key === 'when' && args[0]) args[1](node);
      if (key === 'on_click' && id) buttons.set(id, args[0]);
      if (key === 'tooltip' && id) tips.set(id, args[0]);
      return node;
    } });
  }
  let enabled = false;
  let cutoff = null;
  let disabledAt = null;
  const shared = new Map();
  const commands = [];
  const exec = async (cmd, argv) => {
    const action = argv.at(-1);
    commands.push([cmd, argv.at(-2), action]);
    if (action === 'enable') {
      enabled = true;
      cutoff ??= 1796850000000;
      disabledAt = null;
    }
    if (action === 'disable' && enabled) {
      enabled = false;
      disabledAt = 1796850005000;
    }
    return { code: 0, stdout: JSON.stringify({ available: true, enabled, cutoff, disabledAt }) };
  };
  const App = new Function('View', 'settings', 'window', 'appHome', 'joinAppPath', 'exec', 'setShared', 'h_flex', 'v_flex', 'div', 'image',
    `${body}\nreturn UsagiSettings;`)(class {}, () => ({}), () => ({platform: 'macos'}), () => '/fixture',
      (dir, name) => `${dir}/${name}`, exec, (key, value) => shared.set(key, value), element, element, element, element);
  const app = new App();
  app.prefs = { hookEffects: false, hermesLogPreviews: true };
  app.s = () => SETTINGS_STR.en;
  const cx = { notify: () => {}, spawn: (fn) => fn(cx) };
  await app.updateQuestLog(cx, 'list');
  app.pageHooks({});
  const id = 'us-opt-hermesQuestLog';
  assert.equal(app.questLog.enabled, false);
  assert.equal(SETTINGS_STR.en.hooks.hermesPreviewsTitle, 'Enable Hermes Quest Log');
  assert.match(tips.get(id), /New local Hermes sessions only/);
  assert.deepEqual([...buttons.keys()].filter(id => /hermes/i.test(id)), [id]);
  await buttons.get(id)({}, cx);
  assert.equal(app.questLog.enabled, true);
  assert.equal(shared.get('usagi.questLogEnabled'), true);
  assert.equal(shared.get('usagi.questLogCutoff'), 1796850000000);
  assert.equal(shared.get('usagi.questLogDisabledAt'), null);
  app.pageHooks({});
  await buttons.get(id)({}, cx);
  assert.equal(app.questLog.enabled, false);
  assert.equal(shared.get('usagi.questLogEnabled'), false);
  assert.equal(shared.get('usagi.questLogCutoff'), 1796850000000);
  assert.equal(shared.get('usagi.questLogDisabledAt'), 1796850005000);
  assert.deepEqual(commands.map(call => call[2]), ['list', 'enable', 'disable']);
});
