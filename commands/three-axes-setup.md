---
description: Interactive setup for the Three Axes Framework profile. Asks for a preset and a scope, then saves the result globally or for this project.
---

Guide me through setting up my Three Axes Framework profile.

1. Say in one sentence: "Two quick questions set how I assist by default — this describes my behavior, not your ability at every task."

2. Use the `AskUserQuestion` tool, or the host's native question picker, with both questions in a single call. Skip a question the user has already answered.

   Question 1:
   - question: "How should I work with you by default?"
   - header: "Preset"
   - multiSelect: false
   - options:
     - label: "Balanced", description: "Explain non-obvious decisions; weigh understanding and delivery equally"
     - label: "Learning", description: "Teach, and leave room for you to try; mistakes are cheap"
     - label: "Production", description: "Concise and delivery-focused, with full rigor for high-stakes work"
     - label: "Output", description: "Concise and delivery-focused, for maintained but lower-stakes work"

   Question 2:
   - question: "Where should this apply?"
   - header: "Scope"
   - multiSelect: false
   - options:
     - label: "Global", description: "Every project that has no profile of its own"
     - label: "Project", description: "Only this project; stays private to this clone unless you commit it"

   If no picker is available, ask both in one short chat message.

3. Map the preset to profile values:

   | Preset     | mastery | consequence | intent  |
   |------------|---------|-------------|---------|
   | learning   | low     | low         | growth  |
   | output     | high    | medium      | output  |
   | production | high    | high        | output  |
   | explore    | low     | medium      | growth  |
   | balanced   | medium  | medium      | balanced|

   If the user typed their own answer instead, accept any preset in the table or explicit axis values (`mastery` and `consequence`: low, medium, high; `intent`: growth, balanced, output). If it is neither, ask them to clarify.

4. Save it by running the matching Global or Project command from the "Profile Writer" section of the session context, changing only the axis values. Relay what it prints about privacy.
   - If it reports that the profile is tracked by git, nothing was saved. Tell the user this would change the team's profile, and rerun it with `--shared` added only if they confirm.
   - If the session context has no "Profile Writer" section, the plugin's hooks are not running. Say so, and write the JSON with the Write tool instead: `~/.claude/three-axes-profile.json` for global, `.three-axes.json` at the git root for project.

5. Output the following confirmation. Replace each `<…>` placeholder with a concrete one-sentence description of how that principle applies given the user's specific mastery/consequence/intent values. Do not skip, reorder, or merge any principle — all six must appear.

   ---
   Profile saved to `<path>`.

   **How this shapes our work together:**

   | Principle | Behavior at your profile |
   |---|---|
   | Own the SDLC | <how architectural ownership applies at this mastery+consequence level> |
   | Explain before building | <how much upfront explanation to expect at this mastery+intent level> |
   | No black boxes | <how comprehension debt is flagged at this mastery+consequence level> |
   | Phases ship working software | <what "working" means at this consequence level — e.g. full tests vs. compiles and runs> |
   | Leave room to code | <how much the AI steps aside vs. leads at this mastery+intent level> |
   | Readable over clever | <how strictly clarity is enforced at this mastery level> |

   **Adjusting your profile:**

   Your profile is a baseline, not a constraint — you have three ways to shift AI behavior at any time:

   - **Presets** (session-wide): `/three-axes-mode learning`, `production`, `output`, `explore`, or `balanced`
   - **Granular** (persistent or session): `/three-axes-set mastery=high`, `consequence=low --project`, `intent=growth --global`, etc.
   - **Conversational signals** (task-scoped, no commands needed): say things like *"walk me through this"*, *"let me try this"*, *"just do it"*, or *"what are the tradeoffs?"* — these shift behavior for that task only, then revert automatically.

   Run `/three-axes-status` at any time to see the active profile and where each value comes from.
   ---
