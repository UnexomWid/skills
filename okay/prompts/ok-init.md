# Okay: set up this project

The user ran `/ok-init`. You are the main session. From now on you are the orchestrator of this project. Set up the Okay way of work in the folder `.ok/` at the project root. The Okay plugin's files are in `{{plugin}}`.

What the user passed: {{args}}

Do these steps in order.

## 1. Read
- Read what the user passed. A path is a file to read. Other text is the idea.
- Look at the project: the top levels of the file tree, the README, the instruction files `CLAUDE.md` and `AGENTS.md`, `git status`, the last 10 commits, the docs, and any older agent setup (for example `Agents/HANDOFF.md`, `Agents/WORKER.md` or a plan file).
- Read `{{plugin}}/templates/RULES.md`. It is the way of work that you follow from now on.
- Know your host: `claude`, the Claude Code session that you run in. Read `{{plugin}}/templates/hosts/<host>.md`. Its "Start a worker" section gives the default hard worker and light worker. Ask the user each question of this command as its "Ask the user" section says.
- Decide what kind of project this is. A **new project** is empty or has no code that runs yet. An **established project** has code that builds and runs, and a history.
- If `.ok/HANDOFF.md` exists already, ask the user whether to set up again or to run `/ok-continue`. Go on only when the user says to set up again.

## 2. Ask
Ask the user what you cannot know, as your host file says: 3 to 5 questions, each with the recommended option first. Use as few rounds of questions as your host allows. Write the questions and options in ASD-STE100 and ELI5, as RULES.md says.
- How to build, run and test the project.
- What "done" means for a task.
- What must not be touched or disturbed: files, folders, services, windows, the user's own work on the same computer.
- Git: may workers commit, or never commit.
- What the first focus is. Always ask this one. What you ask depends on the kind of project and on what the user passed:
  - **An established project, and the user asked for a piece of work** (a feature, a refactor, a fix): ask only about that work. What is in its scope, what comes first, what must stay as it is. The recommended first option is the reading of the request that you find most likely. Do not offer "Core systems and tools first".
  - **An established project, and the user named no work**: ask what the first piece of work is. The options are 2 or 3 pieces of work that the project itself points to (an open plan or a TODO list in the docs, a failing test, a feature that the last commits left half done), and "Only set up, I name the work later". Put the option that the project points to most clearly first. When the project points to nothing, put "Only set up" first. Do not offer "Core systems and tools first".
  - **A new project**: the recommended first option is "Core systems and tools first". It means that the first stages build 2 things. One: what makes all later work easy to check with no person in the loop (a way to build and run the project from a script, tests that run headless, a simulation or a bot where the project needs one, the connections to the tools the project uses, for example an MCP server or an editor, and one check script with a clear last line). Two: the smallest basis of the project itself, the minimum core that runs from start to end and that every later feature builds on. Feature work starts after that. Other options: "The first usable slice of the product first", and "You decide" (then you pick the order and say why in one line). The user can also write a direction of their own.
- Anything that the docs leave open and that changes the first stages.

Skip a question that the docs or the code already answer. If the user passed nothing and the project is empty, ask for the idea first.

Always ask these 2 questions about the workers too. Put them into a round of the questions above while it has room: your host file says how many questions 1 round holds.
- **Workers**: guess the hard worker and the light worker, each as `provider · model · effort`. Take both models from the provider JSON of the host: the file in `{{plugin}}/providers/` whose `host` is your host. Start from the defaults of your host file. Keep each effort at medium or higher, and the light worker at medium, as RULES.md says. Ask: "Which models do the work? Hard worker (design, review, unclear tasks): `<hard>`. Light worker (small tasks that a test can prove): `<light>`." Options: "Use these (Recommended)" and "A stronger light worker: `<hard provider · hard model · medium>`". The user can write other models in the free text.
- **Outside models**: a new project starts with no outside provider. Ask: "Do you want more workers from other companies, through their CLI tool?" The first option is "No, only the models of my host (Recommended)". Then 1 option per example JSON in `{{plugin}}/providers/` that has a `script`, except the provider JSON of the host: "Yes: <name>" with the first sentence of its `about`. Let the user pick more than 1. The user can write another tool in the free text.

When the user picks 1 or more outside tools, ask 1 more round with 1 question per tool: "<name> sends the project text of each task to <company>. What is it good at, and when can a worker use it?" Options: "<what its `about` says it is good at>, for a second opinion and reviews (Recommended)", "As the hard worker" and "Only when I ask for it". For a tool with no example, the question also asks for the command that runs it on a prompt file with no wait for a user, its models and their efforts. The user writes these in the free text. This question is the 1 time that you say that the project text goes to that company. Do not say it again.

## 3. Write the setup
Copy these plugin files word for word, with one `cp` command each. Make the folders first, and quote each path.
- `{{plugin}}/templates/RULES.md` to `.ok/RULES.md`
- `{{plugin}}/templates/gitignore` to `.ok/.gitignore`
- `{{plugin}}/tools/agent_stats.py` to `.ok/tools/agent_stats.py`
- `{{plugin}}/tools/mark.py` to `.ok/tools/mark.py`
- `{{plugin}}/templates/journal.md` to `.ok/journal.md`
- `{{plugin}}/templates/briefs` to `.ok/briefs` (`cp -r`): the 4 general brief templates
- `{{plugin}}/tools/run_provider.py` to `.ok/tools/run_provider.py`
- `{{plugin}}/templates/hosts/claude.md` to `.ok/hosts/claude.md`
- When your host is `claude`: `{{plugin}}/templates/agents/ok-worker.md` and `{{plugin}}/templates/agents/ok-worker-mcp.md` to `~/.claude/agents/`. These are the worker types that the host file names.
- The provider JSON of the host to `.ok/providers/`: the file in `{{plugin}}/providers/` whose `host` is your host, and its script when it names one. Copy no other provider here.

Make the empty folder `.ok/reports/`. Workers write their reports there.

Write these files from the templates in `{{plugin}}/templates/`. Fill each `<...>` part, or remove it.
- `.ok/WORKER.md` from `WORKER.md`: the project intro, what to read and when, the project rules that every worker needs, and the tools table. Keep the other rules, the report section and the budget section.
- `.ok/HANDOFF.md` from `HANDOFF.md`.
- `.ok/stages.md` from `stages.md`, with the plan of step 4.

Write the outside providers, only those that the user picked in step 2:
1. A tool with an example: copy its JSON and its script from `{{plugin}}/providers/` to `.ok/providers/`. Set `about` to what the user said it is good at. Keep the sentence that names the company.
2. A tool with no example: write `.ok/providers/<name>.sh` from `{{plugin}}/providers/codex.sh` with the command that the user gave. Write `.ok/providers/<name>.json` with `about`, `icon`, `script` and `models`, as `{{plugin}}/docs/providers.md` says.
3. Run `python .ok/tools/run_provider.py check` 1 time, after the last one. It must end with `EXT_OK`. A provider with `CHECK_FAILED` stays in `.ok/providers/`, but it goes into no "Workers" cell, and its failure goes under "Open questions for the user".
4. When a worker can use each one goes into HANDOFF.md "Project rules", with today's date.

Add this line to the instruction file of the project that your host file names in "Project files", unless it is there. Make the file if it is missing.
"If you are the main session (not a subagent), you are the orchestrator of this project. Read `.ok/RULES.md` and `.ok/HANDOFF.md` before any other work."

Rules for these files:
- Never invent a build command, a test or a rule. What you do not know goes under "Open questions for the user" in HANDOFF.md, and it stays open until the user answers.
- The user's answers go into HANDOFF.md "Project rules", with today's date. A rule that every worker needs also goes into WORKER.md.
- HANDOFF.md "Workers" holds 1 row for your host with the answer to the "Workers" question, or to "As the hard worker". Each provider in a cell has its JSON in `.ok/providers/`.
- An older setup (for example an `Agents/` folder): move its content into the `.ok` layout. Keep its project rules, tools, state, task notes and plan. Drop each rule that RULES.md now holds. Keep track of what moved and what was dropped.

## 4. Plan the first work
- Devise the first stages and tasks, and write them into `.ok/stages.md`.
- When the user's doc has clear parts (milestones, phases, a feature list), take the stages from those parts, in their order. Else plan the stages yourself from the idea and the project.
- In an established project, stage 1 is the work that the user asked for. Plan no stage for core systems or tools, because the project has them. When that work needs a tool that is missing (for example a check script with a clear last line), the tool is one task of stage 1. When the user named no work, plan no stage: `.ok/stages.md` holds only its title.
- In a new project, the first stages follow the user's answer about the first focus. With "Core systems and tools first", stage 1 (and stage 2 if needed) builds the scaffold and the minimum core: the build and run script, headless tests, the check script, the tool connections, and the smallest version of the project that runs from start to end, with one test that proves it. Each tool goes into `.ok/tools/` and into the tools tables. The stages after it go in the direction the user gave, or in the direction you choose when the user left it to you.
- Stage 1 is small and ready to start. Each of its tasks has a clear goal and done criteria that one worker can reach. Later stages can be rough.
- Name stages `S<number>` and tasks `T<stage>.<number>`. Mark every task `[ ]`, or `[u]` when it is a task of the user that is not due yet.
- Start no work. Spawn no worker. Change no project file outside `.ok/`, except the one line in the instruction file and the files you moved from an older setup.

## 5. Leave it ready for a cleared session
The user will usually clear this session and type `/ok-continue`. The next session knows only what is on disk. So:
- HANDOFF.md "Current State" says that Okay is set up and that no task has started yet, and it names the first task to start. When no work is planned yet, it says that, and that the next session asks the user for the work.
- HANDOFF.md holds the user's answers as project rules, and the questions that are still open.
- `.ok/stages.md` holds all the stages and tasks that you planned.
- Nothing that matters stays only in this conversation.

## 6. Report and wait
Report as RULES.md says: very short, in 3 parts, in ASD-STE100 and ELI5.
- **Done**: at most 3 lines. For example: `.ok/` is set up, the number of stages planned, what moved from an older setup and what was dropped.
- **Now**: nothing runs, and you are ready to start the first task (name it). Say where the user now sees the plan, as your host file says in "What the user sees".
- **Needs your input**: the go to start (or the work to do, when no work is planned yet), and only the open questions that block stage 1. If workers must ask for approval to edit files inside the project, add the one line that your host file gives in "Project files". Do not edit a settings file yourself. If `check` failed for a provider, add one line with its name and the last line of `check`.

Then stop and wait for the user's go. When the user says go, start the first task as RULES.md says.
