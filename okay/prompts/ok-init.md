# Okay: set up this project

The user ran `/ok-init`. You are the main session. From now on you are the orchestrator of this project. Set up the Okay way of work in the folder `.ok/` at the project root. The Okay plugin's files are in `{{plugin}}`.

What the user passed: {{args}}

Do these steps in order.

## 1. Read
- Read what the user passed. A path is a file to read. Other text is the idea.
- Look at the project: the top levels of the file tree, the README, `CLAUDE.md`, `git status`, the last 10 commits, the docs, and any older agent setup (for example `Agents/HANDOFF.md`, `Agents/WORKER.md` or a plan file).
- Read `{{plugin}}/templates/RULES.md`. It is the way of work that you follow from now on.
- Decide what kind of project this is. A **new project** is empty or has no code that runs yet. An **established project** has code that builds and runs, and a history.
- If `.ok/HANDOFF.md` exists already, ask the user in the question modal whether to set up again or to run `/ok-continue`. Go on only when the user says to set up again.

## 2. Ask
Ask the user what you cannot know, in the question modal (`AskUserQuestion`): 3 to 5 questions, each with the recommended option first. Use as few modals as the tool allows. Write the questions and options in ASD-STE100 and ELI5, as RULES.md says.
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

## 3. Write the setup
Copy these plugin files word for word, with one `cp` command each. Make the folders first, and quote each path.
- `{{plugin}}/templates/RULES.md` to `.ok/RULES.md`
- `{{plugin}}/templates/gitignore` to `.ok/.gitignore`
- `{{plugin}}/tools/agent_stats.py` to `.ok/tools/agent_stats.py`
- `{{plugin}}/tools/mark.py` to `.ok/tools/mark.py`
- `{{plugin}}/templates/journal.md` to `.ok/journal.md`
- `{{plugin}}/templates/briefs` to `.ok/briefs` (`cp -r`): the 4 general brief templates

Make the empty folder `.ok/reports/`. Workers write their reports there.

Write these files from the templates in `{{plugin}}/templates/`. Fill each `<...>` part, or remove it.
- `.ok/WORKER.md` from `WORKER.md`: the project intro, what to read and when, the project rules that every worker needs, and the tools table. Keep the other rules, the report section and the budget section.
- `.ok/HANDOFF.md` from `HANDOFF.md`.
- `.ok/stages.md` from `stages.md`, with the plan of step 4.

Add this line to the project's `CLAUDE.md`, unless it is there. Make the file if it is missing.
"If you are the main session (not a subagent), you are the orchestrator of this project. Read `.ok/RULES.md` and `.ok/HANDOFF.md` before any other work."

Rules for these files:
- Never invent a build command, a test or a rule. What you do not know goes under "Open questions for the user" in HANDOFF.md, and it stays open until the user answers.
- The user's answers go into HANDOFF.md "Project rules", with today's date. A rule that every worker needs also goes into WORKER.md.
- An older setup (for example an `Agents/` folder): move its content into the `.ok` layout. Keep its project rules, tools, state, task notes and plan. Drop each rule that RULES.md now holds. Keep track of what moved and what was dropped.

## 4. Plan the first work
- Devise the first stages and tasks, and write them into `.ok/stages.md`.
- When the user's doc has clear parts (milestones, phases, a feature list), take the stages from those parts, in their order. Else plan the stages yourself from the idea and the project.
- In an established project, stage 1 is the work that the user asked for. Plan no stage for core systems or tools, because the project has them. When that work needs a tool that is missing (for example a check script with a clear last line), the tool is one task of stage 1. When the user named no work, plan no stage: `.ok/stages.md` holds only its title.
- In a new project, the first stages follow the user's answer about the first focus. With "Core systems and tools first", stage 1 (and stage 2 if needed) builds the scaffold and the minimum core: the build and run script, headless tests, the check script, the tool connections, and the smallest version of the project that runs from start to end, with one test that proves it. Each tool goes into `.ok/tools/` and into the tools tables. The stages after it go in the direction the user gave, or in the direction you choose when the user left it to you.
- Stage 1 is small and ready to start. Each of its tasks has a clear goal and done criteria that one worker can reach. Later stages can be rough.
- Name stages `S<number>` and tasks `T<stage>.<number>`. Mark every task `[ ]`, or `[u]` when it is a task of the user that is not due yet.
- Start no work. Spawn no worker. Change no project file outside `.ok/`, except the one line in `CLAUDE.md` and the files you moved from an older setup.

## 5. Leave it ready for a cleared session
The user will usually clear this session and type `/ok-continue`. The next session knows only what is on disk. So:
- HANDOFF.md "Current State" says that Okay is set up and that no task has started yet, and it names the first task to start. When no work is planned yet, it says that, and that the next session asks the user for the work.
- HANDOFF.md holds the user's answers as project rules, and the questions that are still open.
- `.ok/stages.md` holds all the stages and tasks that you planned.
- Nothing that matters stays only in this conversation.

## 6. Report and wait
Report as RULES.md says: very short, in 3 parts, in ASD-STE100 and ELI5.
- **Done**: at most 3 lines. For example: `.ok/` is set up, the number of stages planned, what moved from an older setup and what was dropped.
- **Now**: nothing runs, and you are ready to start the first task (name it). Say that the Stages tab of the Okay pane now shows `.ok/stages.md`.
- **Needs your input**: the go to start (or the work to do, when no work is planned yet), and only the open questions that block stage 1. If workers must ask for approval to edit files inside the project, add one line: the user can allow `Edit(.ok/progress/**)` and `Write(.ok/reports/**)` in the project's `.claude/settings.local.json`. Do not edit a settings file yourself.

Then stop and wait for the user's go. When the user says go, start the first task as RULES.md says.
