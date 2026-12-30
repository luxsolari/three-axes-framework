#!/usr/bin/env node
import { mkdirSync, statSync } from 'node:fs';
import { dirname, isAbsolute } from 'node:path';
import { globalProfilePath, projectProfileTarget, readProfile, writeProfile } from './lib/profile.mjs';
import { isShared, keepPrivate, parseAxes } from './lib/setup.mjs';

try {
  const args = process.argv.slice(2);
  const flags = args.filter((arg) => arg.startsWith('--'));
  const isProject = (flag) => flag.startsWith('--project=');
  const scopes = flags.filter((flag) => flag === '--global' || isProject(flag));
  if (scopes.length !== 1) throw new Error('Choose one scope: --global or --project=<directory>.');
  const unknown = flags.find((flag) => !isProject(flag) && !['--global', '--shared'].includes(flag));
  if (unknown) throw new Error(`Unknown option: ${unknown}`);
  const values = parseAxes(args.filter((arg) => !arg.startsWith('--')));

  const project = isProject(scopes[0]);
  const directory = scopes[0].slice('--project='.length);
  if (project && !(isAbsolute(directory) && statSync(directory, { throwIfNoEntry: false })?.isDirectory())) {
    throw new Error(`The project must be an existing absolute directory: ${directory}`);
  }
  const target = project ? projectProfileTarget(directory) : globalProfilePath();
  const shared = project && isShared(target);
  if (shared && !flags.includes('--shared')) {
    throw new Error(`${target} is tracked by git, so changing it changes the team's profile. `
      + 'Nothing was saved. If the user confirms, run the same command with --shared added.');
  }

  mkdirSync(dirname(target), { recursive: true });
  const saved = { ...readProfile(target), ...values };
  writeProfile(target, saved);
  process.stdout.write(`Three Axes profile saved to ${target}: ${JSON.stringify(saved)}.\n`);

  if (project && !shared) {
    try {
      if (keepPrivate(target)) {
        process.stdout.write('Private to this clone. To share it as the team default, run: git add -f .three-axes.json\n');
      }
    } catch (error) {
      process.stdout.write(`The profile is saved, but git could not be told to ignore it (${error.message}). Keep it out of commits unless the user wants to share it.\n`);
    }
  }
} catch (error) {
  process.stderr.write(`Three Axes setup failed: ${error.message}\n`);
  process.exitCode = 1;
}
