---
description: Set individual axis values. Usage: /three-axes-set <axis>=<value> [--project|--global]. Default scope is session. Multiple axes can be set in one command.
---

Set one or more Three Axes Framework axis values.

The arguments passed to this command are: $ARGUMENTS

**Valid axes and values:**
- `mastery`: low, medium, high
- `consequence`: low, medium, high
- `intent`: growth, balanced, output

**Scope flags:** `--project` (writes `.three-axes.json` at repo root), `--global` (writes `~/.claude/three-axes-profile.json`). Default (no flag): session only (`~/.claude/three-axes-session.json`).

Follow these steps:

1. Parse `$ARGUMENTS`:
   - Extract scope flag: `--project`, `--global`, or none (session).
   - Extract all `axis=value` pairs (split on spaces, filter those containing `=`).
   - If no axis=value pairs found, respond: "Usage: /three-axes-set <axis>=<value> [--project|--global]" and stop.

2. **Validate all pairs before writing anything:**
   - Check each axis name is one of: mastery, consequence, intent.
   - Check each value is valid for that axis.
   - If ANY validation fails, list ALL errors and stop. Do not write any files.

3. For `--global` or `--project`, run the matching command from the "Profile Writer" section of the session context, passing only the axes the user gave. It keeps the other saved axes. Relay what it prints about privacy.
   - If it reports that the profile is tracked by git, nothing was saved. Tell the user this would change the team's profile, and rerun it with `--shared` added only if they confirm.
   - If the session context has no "Profile Writer" section, the plugin's hooks are not running. Say so, then follow step 4 for `~/.claude/three-axes-profile.json` (global) or `.three-axes.json` at the git root (project).

4. For session scope, read `~/.claude/three-axes-session.json` (treat missing as `{}`). Keep only the three known axis keys (`mastery`, `consequence`, `intent`), merge the new values in, and write the result using the Write tool.

5. Confirm: "Set <axis>=<value> [, <axis>=<value>...] in <scope> profile." where scope is `session`, `project`, or `global`.
   Add: "Use `/three-axes-status` to see the full resolved profile."
