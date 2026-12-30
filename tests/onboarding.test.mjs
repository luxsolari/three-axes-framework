import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import test from 'node:test';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const CODEX = existsSync(join(ROOT, '.codex-plugin'));
const INJECTOR = CODEX ? 'inject-framework-codex.mjs' : 'inject-framework.mjs';

function fixture(t, { pluginRoot = ROOT, projectName = "project with 'quotes'" } = {}) {
  const temp = mkdtempSync(join(tmpdir(), 'three-axes-onboarding-'));
  t.after(() => rmSync(temp, { recursive: true, force: true }));
  const cwd = join(temp, projectName);
  const outside = join(temp, 'outside');
  const home = join(temp, 'home');
  const config = join(home, CODEX ? 'custom-codex' : '.claude');
  mkdirSync(cwd, { recursive: true });
  mkdirSync(outside, { recursive: true });
  mkdirSync(config, { recursive: true });
  const env = { ...process.env, HOME: home, USERPROFILE: home, CODEX_HOME: config, CLAUDE_PLUGIN_ROOT: pluginRoot };
  // Fixtures stay independent of an enclosing checkout when TEMP is customized.
  const initialized = spawnSync('git', ['init', '-q', cwd], { env, encoding: 'utf8' });
  assert.equal(initialized.status, 0, initialized.stderr);
  const global = join(config, 'three-axes-profile.json');
  const project = join(cwd, '.three-axes.json');
  const session = join(config, 'three-axes-session.json');
  const invoke = (script, payload, args = []) => {
    const result = spawnSync(process.execPath, [join(pluginRoot, 'hooks', script), ...args], {
      cwd: temp, env, input: JSON.stringify({ cwd, ...payload }), encoding: 'utf8',
    });
    assert.ifError(result.error);
    return { ...result, output: result.stdout ? JSON.parse(result.stdout) : undefined };
  };
  const invokeWithoutWorkspace = (script, payload, args = []) => {
    const result = spawnSync(process.execPath, [join(pluginRoot, 'hooks', script), ...args], {
      cwd: temp, env, input: JSON.stringify(payload), encoding: 'utf8',
    });
    assert.ifError(result.error);
    return { ...result, output: result.stdout ? JSON.parse(result.stdout) : undefined };
  };
  const start = (source = 'startup', at = cwd) => invoke(INJECTOR, { source, cwd: at })
    .output.hookSpecificOutput.additionalContext;
  const report = (at = cwd) => invoke('report-profile.mjs', { hook_event_name: 'UserPromptSubmit', cwd: at })
    .output.hookSpecificOutput.additionalContext;
  const configure = (args, at = cwd) => spawnSync(process.execPath,
    [join(pluginRoot, 'hooks', 'configure-profile.mjs'), ...args.map((arg) => (arg === '--project' ? `--project=${at}` : arg))],
    // Run elsewhere: the named directory decides the target, not the shell's.
    { cwd: temp, env, encoding: 'utf8' });
  const git = (...args) => spawnSync('git', args, { cwd, env, encoding: 'utf8' });
  const write = (path, value) => writeFileSync(path, JSON.stringify(value));
  const read = (path) => JSON.parse(readFileSync(path, 'utf8'));
  return { temp, cwd, outside, home, config, global, project, session, env, start, report, configure, git, invoke, invokeWithoutWorkspace, write, read };
}

function executeSetup(command, f, powershell = 'powershell.exe') {
  return process.platform === 'win32'
    ? spawnSync(powershell, ['-NoLogo', '-NoProfile', '-NonInteractive', '-Command', command], {
      env: f.env, cwd: f.cwd, encoding: 'utf8', windowsHide: true,
    })
    : spawnSync('/bin/sh', ['-c', command], { env: f.env, cwd: f.cwd, encoding: 'utf8' });
}

const DEFAULTS = { mastery: 'medium', consequence: 'medium', intent: 'balanced' };
const REMINDER = /## No Saved Profile/;
const commandFor = (scope, context) => context.match(new RegExp(`^${scope}: (.+)$`, 'm'))[1];
const succeeded = (result) => assert.equal(result.status, 0, result.stderr);

test('no hook can block a prompt or a tool call', (t) => {
  const { hooks } = JSON.parse(readFileSync(join(ROOT, 'hooks/hooks.json')));
  assert.deepEqual(Object.keys(hooks).sort(), ['SessionStart', 'UserPromptSubmit']);
  const f = fixture(t);
  const malformed = spawnSync(process.execPath, [join(ROOT, 'hooks/report-profile.mjs')], { env: f.env, input: '{bad', encoding: 'utf8' });
  // Exit 2 would reject the prompt; any other failure is non-blocking.
  assert.equal(malformed.status, 1);
  assert.equal(malformed.stdout, '');
});

test('an unconfigured session runs on labelled defaults with one deferred reminder', (t) => {
  const f = fixture(t);
  const context = f.start();
  assert.match(context, /mastery: medium \(default\)/);
  assert.match(context, REMINDER);
  assert.match(context, /do not\s+pause, ask setup questions/);
  assert.match(f.report(), /intent: balanced \(default\)/);
  assert.doesNotMatch(f.report(), REMINDER);
  assert.match(f.start('clear'), REMINDER);
  for (const source of ['resume', 'compact']) assert.doesNotMatch(f.start(source), REMINDER);
});

test('any valid saved profile stops the reminder; invalid or session-only ones do not', (t) => {
  const f = fixture(t);
  for (const path of [f.global, f.project]) {
    f.write(path, { consequence: 'high' });
    assert.doesNotMatch(f.start(), REMINDER);
    rmSync(path);
  }
  for (const value of ['{}', '{bad json', 'null', '[]', '"high"', '{"mastery":"expert"}', '{"unknown":"high"}']) {
    writeFileSync(f.global, value);
    assert.match(f.start(), REMINDER);
  }
  f.write(f.session, { mastery: 'high' });
  assert.match(f.start('clear'), REMINDER);
});

test('keeping the defaults saves them globally and stops the reminder', (t) => {
  const f = fixture(t);
  succeeded(executeSetup(commandFor('Global', f.start()), f));
  assert.deepEqual(f.read(f.global), DEFAULTS);
  assert.equal(existsSync(f.project), false);
  assert.doesNotMatch(f.start(), REMINDER);
});

test('hook events without a workspace produce no report', (t) => {
  const f = fixture(t);
  const result = f.invokeWithoutWorkspace('report-profile.mjs', { hook_event_name: 'UserPromptSubmit', prompt: 'Just chat' });
  succeeded(result);
  assert.equal(result.output, undefined);
});

test('the nearest valid project profile applies across nested repositories', (t) => {
  const f = fixture(t);
  const nested = join(f.cwd, 'nested repo');
  const source = join(nested, 'src');
  mkdirSync(source, { recursive: true });
  succeeded(spawnSync('git', ['init', '-q', nested], { env: f.env, encoding: 'utf8' }));

  f.write(f.project, { mastery: 'high' });
  assert.match(f.report(source), /mastery: high \(project\)/);
  assert.doesNotMatch(f.start('startup', source), REMINDER);

  writeFileSync(join(nested, '.three-axes.json'), '{}');
  assert.match(f.report(source), /mastery: high \(project\)/);

  f.write(join(nested, '.three-axes.json'), { intent: 'growth' });
  assert.match(f.report(source), /intent: growth \(project\)/);
  assert.match(f.report(source), /mastery: medium \(default\)/);
  assert.match(f.report(f.cwd), /mastery: high \(project\)/);
});

test('profile lookup follows a directory alias to its real location', (t) => {
  const f = fixture(t);
  const source = join(f.cwd, 'src');
  mkdirSync(source);
  f.write(f.project, { mastery: 'high' });
  const alias = join(f.outside, 'alias');
  symlinkSync(source, alias, process.platform === 'win32' ? 'junction' : 'dir');
  assert.match(f.report(alias), /mastery: high \(project\)/);
});

test('a project profile is saved at the git root and stays out of commits', (t) => {
  const f = fixture(t);
  const source = join(f.cwd, 'src');
  mkdirSync(source);
  const exclude = join(f.cwd, '.git', 'info', 'exclude');
  mkdirSync(dirname(exclude), { recursive: true });
  writeFileSync(exclude, 'existing-entry');

  const first = f.configure(['--project', 'mastery=high', 'intent=output'], source);
  succeeded(first);
  assert.match(first.stdout, /Private to this clone/);
  assert.deepEqual(f.read(f.project), { mastery: 'high', intent: 'output' });
  assert.equal(f.git('status', '--porcelain').stdout, '');

  succeeded(f.configure(['--project', 'mastery=low'], source));
  assert.deepEqual(f.read(f.project), { mastery: 'low', intent: 'output' });
  assert.equal(readFileSync(exclude, 'utf8'), 'existing-entry\n/.three-axes.json\n');
});

test('a project profile works in a linked worktree', (t) => {
  const f = fixture(t);
  succeeded(f.git('-c', 'user.name=t', '-c', 'user.email=t@example.invalid', '-c', 'commit.gpgsign=false', 'commit', '-q', '--allow-empty', '-m', 'init'));
  const worktree = join(f.outside, 'worktree');
  succeeded(f.git('worktree', 'add', '-q', worktree));
  succeeded(f.configure(['--project', 'mastery=high'], worktree));
  assert.equal(spawnSync('git', ['status', '--porcelain'], { cwd: worktree, env: f.env, encoding: 'utf8' }).stdout, '');
});

test('a tracked project profile changes only with explicit confirmation', (t) => {
  const f = fixture(t);
  f.write(f.project, { mastery: 'low' });
  succeeded(f.git('add', '.three-axes.json'));
  const refused = f.configure(['--project', 'mastery=high']);
  assert.equal(refused.status, 1);
  assert.match(refused.stderr, /team's profile.*--shared/);
  assert.deepEqual(f.read(f.project), { mastery: 'low' });

  const confirmed = f.configure(['--project', 'mastery=high', '--shared']);
  succeeded(confirmed);
  assert.doesNotMatch(confirmed.stdout, /Private/);
  assert.deepEqual(f.read(f.project), { mastery: 'high' });
});

test('outside a repository the project profile is saved in place', (t) => {
  const f = fixture(t);
  const saved = f.configure(['--project', 'mastery=high'], f.outside);
  succeeded(saved);
  assert.doesNotMatch(saved.stdout, /Private/);
  assert.deepEqual(f.read(join(f.outside, '.three-axes.json')), { mastery: 'high' });
});

test('the writer rejects invalid input without touching saved profiles', (t) => {
  const f = fixture(t);
  f.write(f.project, { intent: 'growth' });
  for (const args of [
    ['--project', 'mastery=expert'], ['--project'], ['mastery=high'],
    ['--project', '--global', 'mastery=high'], ['--project', '--force', 'mastery=high'],
    ['--project=relative', 'mastery=high'], [`--project=${join(f.temp, 'missing')}`, 'mastery=high'],
    ['--project', 'mastery=high', 'mastery=low'], ['--project', 'unknown=high'],
  ]) assert.equal(f.configure(args).status, 1, args.join(' '));
  assert.deepEqual(f.read(f.project), { intent: 'growth' });
  assert.equal(existsSync(f.global), false);
});

test('documented source field preserves session settings except on startup', (t) => {
  const f = fixture(t);
  f.write(f.project, { mastery: 'low' });
  for (const source of ['resume', 'clear', 'compact', 'startup']) {
    f.write(f.session, { mastery: 'high' });
    const result = f.invoke(INJECTOR, { source, session_event: 'startup' });
    assert.equal(result.status, 0, result.stderr);
    assert.equal(existsSync(f.session), source !== 'startup');
    assert.match(result.output.hookSpecificOutput.additionalContext,
      source === 'startup' ? /mastery: low \(project\)/ : /mastery: high \(session\)/);
  }
});

test('every session lifecycle source uses the portable SessionStart envelope', (t) => {
  const f = fixture(t);
  for (const source of ['startup', 'resume', 'clear', 'compact']) {
    const result = f.invoke(INJECTOR, { source });
    assert.equal(result.status, 0, result.stderr);
    assert.deepEqual(Object.keys(result.output).sort(), ['hookSpecificOutput', 'suppressOutput', 'systemMessage']);
    assert.equal(result.output.additionalContext, undefined);
    assert.deepEqual(Object.keys(result.output.hookSpecificOutput).sort(), ['additionalContext', 'hookEventName']);
    assert.equal(result.output.hookSpecificOutput.hookEventName, 'SessionStart');
    assert.equal(typeof result.output.hookSpecificOutput.additionalContext, 'string');
  }
});

test('the writer command survives unusual installation and project paths', (t) => {
  const parent = fixture(t);
  const unusual = "plugin's ‘smart’ ‚low‛ $(Write-Output SUBSTITUTED) ` ; & [] %PCT% !bang! Ω";
  const pluginRoot = join(parent.outside, unusual);
  for (const folder of ['hooks', 'skills']) cpSync(join(ROOT, folder), join(pluginRoot, folder), { recursive: true });
  const f = fixture(t, { pluginRoot, projectName: unusual.replace('plugin', 'project') });
  const context = f.start();
  if (process.platform === 'win32') assert.match(context, /PowerShell/);
  const written = executeSetup(commandFor('Project', context), f);
  assert.ifError(written.error);
  succeeded(written);
  assert.deepEqual(f.read(f.project), DEFAULTS);
  assert.equal(f.git('status', '--porcelain').stdout, '');
});

test('PowerShell 7 executes the same literal writer command', { skip: process.platform !== 'win32' }, (t) => {
  const f = fixture(t, { projectName: "project's $(Write-Output SUBSTITUTED) ` & [] Ω" });
  const written = executeSetup(commandFor('Project', f.start()), f, 'pwsh.exe');
  assert.ifError(written.error);
  succeeded(written);
  assert.deepEqual(f.read(f.project), DEFAULTS);
});

test('setup and mode commands define the same presets', () => {
  const presets = (file) => [...readFileSync(join(ROOT, 'commands', file), 'utf8')
    .matchAll(/^\s*\|\s*(learning|output|production|explore|balanced)\s*\|(.+)\|\s*$/gm)]
    .map(([, name, axes]) => [name, ...axes.split('|').map((axis) => axis.trim())]);
  assert.equal(presets('three-axes-setup.md').length, 5);
  assert.deepEqual(presets('three-axes-setup.md'), presets('three-axes-mode.md'));
});
