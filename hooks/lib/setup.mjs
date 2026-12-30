import { execFileSync } from 'node:child_process';
import { appendFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DEFAULTS, PROJECT_PROFILE_NAME, validateProfile } from './profile.mjs';

const writer = resolve(dirname(fileURLToPath(import.meta.url)), '../configure-profile.mjs');
const windows = process.platform === 'win32';
// PowerShell treats smart single quotes as delimiters too. All other shell
// metacharacters stay literal inside the selected shell's single-quoted string.
const quote = (value) => windows
  ? `'${value.replace(/['\u2018\u2019\u201a\u201b]/gu, (char) => char + char)}'`
  : `'${value.replaceAll("'", "'\\''")}'`;

// The project command names its directory instead of relying on the shell's:
// Windows PowerShell 5.1 starts elsewhere when the path contains brackets.
export function setupCommand(values, directory) {
  const axes = Object.entries(values).map(([axis, value]) => `${axis}=${value}`).join(' ');
  const scope = directory === undefined ? '--global' : quote(`--project=${directory}`);
  return `${windows ? '& ' : ''}${quote(process.execPath)} ${quote(writer)} ${scope} ${axes}`;
}

export function writerContext(cwd) {
  return `## Profile Writer

Save persistent profiles with this command, not by editing the files directly.
${windows ? 'Run it with the native PowerShell tool, not cmd.exe or Bash.' : 'Run it with the Bash tool or another POSIX shell.'}
Keep the quoted paths literal. Change only the axis values, or drop the axes that
should stay as they are. The project command saves for the repository or folder it
names; change that path only when the user means a different project.

Global: ${setupCommand(DEFAULTS)}
Project: ${setupCommand(DEFAULTS, cwd)}`;
}

export function reminderContext() {
  return `## No Saved Profile

No Three Axes profile is saved, so the defaults above apply. Work normally: do not
pause, ask setup questions, or bring up setup before doing what was asked.

After you finish the first task in this session that changed files, end that reply
with this line, once: "Running on Three Axes defaults (mastery: ${DEFAULTS.mastery}, consequence: ${DEFAULTS.consequence}, intent: ${DEFAULTS.intent}). Run \`/three-axes-setup\` to tune them, or say 'keep defaults' to stop this reminder."
Leave it out for conversation and read-only tasks, when no person will read the
reply, when the reply must follow a strict output format, or when a profile has
been saved since.

If the user says to keep the defaults, run the Global command above unchanged.`;
}

export function parseAxes(args) {
  if (args.length === 0) throw new Error('Provide at least one axis=value.');
  const values = {};
  for (const arg of args) {
    const pair = arg.split('=');
    if (pair.length !== 2 || Object.hasOwn(values, pair[0])) throw new Error('Invalid or duplicate axis.');
    values[pair[0]] = pair[1];
  }
  const errors = validateProfile(values);
  if (errors.length) throw new Error(errors.join('\n'));
  return values;
}

const git = (cwd, ...args) => execFileSync('git', args, {
  cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'],
}).trim();

const gitSucceeds = (cwd, ...args) => {
  try { git(cwd, ...args); return true; } catch { return false; }
};

export function isShared(target) {
  return gitSucceeds(dirname(target), 'ls-files', '--error-unmatch', '--', PROJECT_PROFILE_NAME);
}

// Keeps an untracked project profile out of accidental commits through the
// clone-local exclude file, leaving the repository's own .gitignore alone.
// Returns false outside a git repository, where there is nothing to exclude.
export function keepPrivate(target) {
  const root = dirname(target);
  if (!gitSucceeds(root, 'rev-parse', '--show-toplevel')) return false;
  if (gitSucceeds(root, 'check-ignore', '-q', '--', PROJECT_PROFILE_NAME)) return true;
  const exclude = resolve(root, git(root, 'rev-parse', '--git-path', 'info/exclude'));
  mkdirSync(dirname(exclude), { recursive: true });
  const current = existsSync(exclude) ? readFileSync(exclude, 'utf8') : '';
  const separator = current === '' || current.endsWith('\n') ? '' : '\n';
  appendFileSync(exclude, `${separator}/${PROJECT_PROFILE_NAME}\n`);
  return true;
}
