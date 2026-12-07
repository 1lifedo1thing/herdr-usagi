import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const src = readFileSync(new URL('./main.js', import.meta.url), 'utf8');
const view = src.replace(/^import .*;\n/gm, '').replace('export default class ', 'class ');
const load = new Function('View', 'exec', 'settings', 'appHome', 'readTextFile', 'home', 'window',
  `const ROSTER = [];\n${view}\nreturn runHelper;`);

test('Chronicle lets Herdr translate cwd before running a relative helper inside WSL', async () => {
  const calls = [];
  const host = 'D:\\Usagi mod files';
  const run = load(class {}, async (...args) => calls.push(args), () => ({wsl:'Fixture distro'}),
    () => host, () => null, () => '/home/fixture', () => ({platform:'windows'}));
  await run('hermes_events.py', ['~/custom/core'], 28000);
  assert.deepEqual(calls, [['python3', ['-X', 'utf8', './mods/usagi-chronicle/hermes_events.py', '~/custom/core'],
    {timeout:28000, cwd:host}]]);
});

test('Chronicle leaves native Windows paths and interpreter alone', async () => {
  const calls = [];
  const run = load(class {}, async (...args) => calls.push(args),
    () => ({}), () => 'C:\\Herdr', () => null, () => 'C:\\User', () => ({platform:'windows'}));
  await run('chronicle.py', ['{}'], 60000);
  assert.deepEqual(calls, [['python', ['-X', 'utf8', 'C:\\Herdr/mods/usagi-chronicle/chronicle.py', '{}'], {timeout:60000}]]);
});
