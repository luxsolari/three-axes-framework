#!/usr/bin/env node
import { activeProfile, formatProfile } from './lib/profile.mjs';

// Reports the profile in effect with each prompt, so an edit made mid-session
// or a change of directory is picked up. Calibration is a preference, not a
// safety check: nothing here may block a prompt, so failures exit 1, never 2.
try {
  const chunks = [];
  for await (const chunk of process.stdin) chunks.push(chunk);
  const input = JSON.parse(Buffer.concat(chunks).toString('utf8'));
  if (typeof input.cwd === 'string' && input.cwd.length > 0) {
    process.stdout.write(`${JSON.stringify({ hookSpecificOutput: {
      hookEventName: 'UserPromptSubmit',
      additionalContext: `Three Axes active profile:\n${formatProfile(activeProfile(input.cwd))}`,
    } })}\n`);
  }
} catch (error) {
  process.stderr.write(`Three Axes profile report failed: ${error.message}\n`);
  process.exitCode = 1;
}
