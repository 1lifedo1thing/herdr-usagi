import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { resumeArgv } from './logic.js';

const src = readFileSync(new URL('./main.js', import.meta.url), 'utf8');
assert.match(src, /^import \{[^}]*\bspaces\b[^}]*\} from "herdr";/m);
const view = src.replace(/^import .*;\n/gm, '').replace('export default class UsagiAgentSessions', 'class UsagiAgentSessions');
const factory = new Function('View','spaces','run','resumeArgv','home','shared','exec','appHome','settings','terminals','Date',`${view}\nreturn {UsagiAgentSessions, scanSessions};`);
const make = (...bindings) => factory(...Array.from({length:10}, (_, i) => bindings[i]), bindings[10] ?? Date);

test('opening a Hermes history row targets a local space and matches only Hermes resumes', async () => {
  const calls=[];
  const {UsagiAgentSessions: App}=make(class {}, () => [{id:'farside/s1',machine:'farside',active:true},{id:'local',machine:null}],
    (command,args) => calls.push([command,args]), resumeArgv, () => '/home/fixture', () => null, null, null, null, () => []);
  const app=new App();
  app.agentKey=() => 'hermes';
  const session={id:'local-1',title:'Disposable saved session'};
  const term=(address,argv,report) => ({address,state:'live',labels:{'herdr.space':'fixture'},argv,report});
  await app.openSession(session,[term('farside/t2',['hermes','--resume','local-1']),term('t3',['hermes','--resume','local-123']),
    term('t5',['agy','--resume','local-1'],{app:'antigravity'})]);
  assert.deepEqual(calls[0],['tab.new',{name:'Disposable saved session',folder:'/home/fixture',argv:['hermes','--resume','local-1'],space:'local'}]);
  await app.openSession(session,[term('t4',['/local/bin/hermes','--resume=local-1'])]);
  assert.deepEqual(calls[1],['agent.focus',{terminal:'t4'}]);
});

test('resume falls back to home when the recorded directory no longer exists', async () => {
  const calls = [];
  const checks = [];
  const {UsagiAgentSessions: App} = make(class {}, () => [], (command,args) => calls.push([command,args]), resumeArgv,
    () => '/home/fixture', () => null, async (_cmd,args) => { checks.push(args.at(-1)); return {code:1}; }, null, null, () => []);
  const app = new App();
  app.agentKey = () => 'hermes';
  app.nodeBin = 'node';
  await app.openSession({id:'local-1',title:'Disposable',cwd:'/deleted/worktree'}, []);
  assert.deepEqual(checks, ['/deleted/worktree']);
  assert.deepEqual(calls, [['space.new',{machine:'',tab:'Disposable',folder:'/home/fixture',argv:['hermes','--resume','local-1'] }]]);
});

test('History runs its relative scanner in the app directory in WSL', async () => {
  const calls = [];
  const host = 'C:\\Herdr config';
  const {scanSessions} = make(class {}, null, null, resumeArgv, null, null, async (...args) => calls.push(args),
    () => host, () => ({wsl:'Fixture distro'}));
  await scanSessions('node', 'hermes');
  assert.deepEqual(calls, [['node', ['--no-warnings', './mods/usagi-agent-sessions/list.mjs', '--agent', 'hermes'],
    {timeout:15000, cwd:host}]]);
});

const saved = {id:'local-1', title:'Disposable saved session', cwd:'/fixture/worktree'};
const term = (argv, app) => ({address:'t8', state:'live', labels:{'herdr.space':'fixture'}, argv,
  report: app ? {app} : null});

test('matches the exact Hermes resume inside Herdr PowerShell and POSIX wrappers', () => {
  const {UsagiAgentSessions: App} = make(class {});
  const app = new App();
  app.agentKey = () => 'hermes';
  const pwsh = (command) => ['C:\\Program Files\\PowerShell\\7\\pwsh.exe','-NoExit','-Command',command];
  const win = term(pwsh("& 'C:\\User''s apps\\hermes.exe' '--resume' 'local-1'"));
  const posix = term(['/bin/zsh','-lic','"$@"; exec "$0" -li','/bin/zsh','hermes','--resume=local-1']);
  const fish = term(['/opt/homebrew/bin/fish','-lic','command $argv[2..]; exec $argv[1] -li','/opt/homebrew/bin/fish','hermes','-r','local-1']);
  for (const k of [win, posix, fish]) assert.equal(app.liveTerminalFor(saved, [k]), k);

  for (const k of [
    term(pwsh("& 'hermes' '--resume' 'local-123'"), 'hermes'),
    term(pwsh("& 'agy' '--resume' 'local-1'")),
    term(pwsh("& 'hermes' '--resume' 'local-1'"), 'antigravity'),
    term(pwsh("& 'echo' 'hermes' '--resume' 'local-1'")),
    term(pwsh("& 'hermes' '--resume' 'local-1''"), 'hermes'),
    term(['hermes','--','--resume','local-1'], 'hermes'),
    term(['/bin/zsh','-lic','printf %s "$@"','/bin/zsh','hermes','--resume','local-1'], 'hermes'),
  ]) assert.equal(app.liveTerminalFor(saved, [k]), undefined);
});

test('PowerShell resume matching accepts only identical doubled quote characters', () => {
  const {UsagiAgentSessions: App} = make(class {});
  const app = new App();
  app.agentKey = () => 'hermes';
  const wrapped = (path) => term(['pwsh.exe','-NoExit','-Command',`& '${path}' '--resume' 'local-1'`]);
  for (const quote of ["'", '‘', '’', '‚', '‛']) {
    const valid = wrapped(`C:\\User${quote}${quote}s apps\\hermes.exe`);
    assert.equal(app.liveTerminalFor(saved, [valid]), valid);
  }
  const mixed = wrapped("C:\\User’'s apps\\hermes.exe");
  assert.equal(app.liveTerminalFor(saved, [mixed]), undefined);
});

test('resumes in a new tab after Hermes exits and leaves its shell running', async () => {
  const calls = [];
  const launch = ['/bin/zsh','-lic','"$@"; exec "$0" -li','/bin/zsh','hermes','--resume','local-1'];
  const exited = {...term(launch), program:{key:'shell', shell:true}};
  const starting = {...term(launch), program:{key:'hermes', shell:false}};
  const {UsagiAgentSessions: App} = make(class {}, () => [{id:'local', active:true}],
    (action,args) => calls.push([action,args]), resumeArgv, () => '/home/fixture', () => null,
    async () => ({code:0}), null, null, () => [exited]);
  const app = new App();
  app.agentKey = () => 'hermes';
  app.nodeBin = 'node';
  assert.equal(app.liveTerminalFor(saved, [starting]), starting, 'match before the first Hermes status report');
  await app.openSession(saved, [exited]);
  assert.deepEqual(calls, [['tab.new',{name:'Disposable saved session',folder:saved.cwd,
    argv:['hermes','--resume','local-1'],space:'local'}]]);
});

test('rapid repeat clicks dispatch only one Hermes launch while the terminal list catches up', async () => {
  const calls = [];
  let now = 100;
  let finish;
  const preflight = new Promise((resolve) => { finish = resolve; });
  const {UsagiAgentSessions: App} = make(class {}, () => [{id:'local', active:true}],
    (command,args) => calls.push([command,args]), resumeArgv, () => '/home/fixture', () => null,
    () => preflight, null, null, () => [], {now:() => now});
  const app = new App();
  app.agentKey = () => 'hermes';
  app.nodeBin = 'node';
  const clicks = [app.openSession(saved, []), app.openSession(saved, [])];
  finish({code:0});
  await Promise.all(clicks);
  await app.openSession(saved, []);
  await app.openSession({...saved, id:'other-1'}, []);
  assert.deepEqual(calls.map(([action, args]) => [action,args.argv[2]]), [['tab.new','local-1'],['tab.new','other-1']]);
  now += 10000;
  await app.openSession(saved, []);
  assert.equal(calls.at(-1)[1].argv[2], 'local-1', 'a failed launch can be retried after the guard expires');
});

test('focuses a Hermes resume that appeared during directory validation', async () => {
  const calls = [];
  const live = term(['hermes','--resume','local-1'], 'hermes');
  const {UsagiAgentSessions: App} = make(class {}, () => [], (action,args) => calls.push([action,args]),
    resumeArgv, () => '/home/fixture', () => null, async () => ({code:0}), null, null, () => [live]);
  const app = new App();
  app.agentKey = () => 'hermes';
  app.nodeBin = 'node';
  await app.openSession(saved, []);
  assert.deepEqual(calls, [['agent.focus',{terminal:'t8'}]]);
});
