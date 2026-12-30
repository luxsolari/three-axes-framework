#!/usr/bin/env node
/**
 * Three Axes Framework — SessionStart injector
 *
 * Reads the SKILL.md, resolves the profile cascade,
 * wipes the session file on startup, and injects everything as additionalContext.
 */

import { readFileSync, unlinkSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import {
  activeProfile,
  formatProfile,
  hasPersistentProfile,
  sessionProfilePath,
} from './lib/profile.mjs';
import { reminderContext, writerContext } from './lib/setup.mjs';

const pluginRoot = process.env.CLAUDE_PLUGIN_ROOT;
if (!pluginRoot) process.exit(0);

// --- Read event type from stdin ---
let sessionEvent = 'startup';
let cwd = process.cwd();
try {
  const chunks = [];
  for await (const chunk of process.stdin) chunks.push(chunk);
  const input = JSON.parse(Buffer.concat(chunks).toString('utf8'));
  // source is the host field; keep the older aliases for compatibility.
  cwd = input.cwd || cwd;
  sessionEvent = input.source ?? input.session_event ?? input.trigger ?? input.event ?? 'startup';
} catch { /* default to startup — safe: wipes session, never skips injection */ }

// --- Wipe session file on startup only ---
const sessionPath = sessionProfilePath();
if (sessionEvent === 'startup' && existsSync(sessionPath)) {
  try { unlinkSync(sessionPath); } catch { /* ignore */ }
}

// --- Load SKILL.md ---
const skillPath = join(pluginRoot, 'skills', 'three-axes-framework', 'SKILL.md');
let skillContent;
try {
  skillContent = readFileSync(skillPath, 'utf8');
} catch {
  process.exit(0);
}
const frameworkBody = skillContent.replace(/^---[\s\S]*?---\n/, '').trim();

// --- Build profile context ---
const sections = [
  frameworkBody,
  `## Active Profile\n\n${formatProfile(activeProfile(cwd))}`,
  writerContext(cwd),
];
// Resume and compact continue a session that may already have shown the
// reminder, so only a fresh conversation asks for it.
if (['startup', 'clear'].includes(sessionEvent) && !hasPersistentProfile(cwd)) {
  sections.push(reminderContext());
}

// --- Output ---
const output = {
  suppressOutput: true,
  systemMessage: 'Three Axes Framework active.',
  hookSpecificOutput: {
    hookEventName: 'SessionStart',
    additionalContext: sections.join('\n\n'),
  },
};

process.stdout.write(JSON.stringify(output) + '\n');
