import json
import os
import re
import subprocess
import sys
import tempfile

PLUGIN = os.path.abspath(sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(__file__), ".."))
CLAUDE_LINE = "If you are the main session (not a subagent), you are the orchestrator of this project. Read `.ok/RULES.md` and `.ok/HANDOFF.md` before any other work."
failures = []


def text(path):
    with open(os.path.join(PLUGIN, path), encoding="utf-8") as file:
        return file.read()


def holds(path, *parts):
    body = text(path)
    for part in parts:
        if part not in body:
            failures.append(f"{path}: misses {part!r}")


def lacks(path, *patterns):
    body = text(path)
    for pattern in patterns:
        if re.search(pattern, body):
            failures.append(f"{path}: must not hold {pattern!r}")


version = json.loads(text(".claude-plugin/plugin.json"))["version"]
rules = text("templates/RULES.md").splitlines()
if rules[0] != f"# Okay Rules {version}":
    failures.append(f"templates/RULES.md: first line {rules[0]!r} does not name version {version}")
if not 80 <= len(rules) <= 120:
    failures.append(f"templates/RULES.md: {len(rules)} lines, not 80 to 120")

holds(
    "templates/RULES.md",
    "Pick each worker by `.ok/hosts/<host>.md` \"Models\" and the changes in HANDOFF.md \"Workers\".",
    "run `mark.py --renumber` at once", "Fix each id that HANDOFF.md names by that list",
    "Add a task with `mark.py <id> add \"<text>\" [--after <id>]`", "never with `sed`", "`--renumber`, `--empty-journal`",
    "Sort each message of the user first: an order, a question, a remark, or a wish for today only.",
    "Only an order changes the work", "`Q:`, `NOTE:` and `RULE:`",
    "**Design choices**: where the user gives you freedom", "A design choice of the user stays until the user changes it.",
    "Ask no question, and give the user the count",
    "Show, do not tell: write no line about the text itself", "A large report is 1 HTML page with a cheat sheet at its top.",
    "a critic with eyes or ears that did not make the draft", "1 cheap preview before a design or a build",
    "A new check or gate names, in a few words, the fault that it caught.",
    "`mark.py <task id> start --worker \"<title>\"`, then `python .ok/tools/run_provider.py run <provider> <model> <effort> <brief file> --title \"<title>\"` in the background",
    "Its answer is advice until a check proves it.", "A worker starts no worker.",
    "Put nothing into the host's own memory.", "to a light worker", "as your host file says",
    "Read `.ok/WORKER.md` first.", "files it owns", "disjoint files",
    "then writes its test and sees it pass", "never loosens",
    "about 200,000 tokens", "`.ok/stages.md`", "`S<number>`", "`T<stage>.<number>`",
    "- [u] T1.5", "- [U] T1.6", "Change `[u]` to `[U]` at the moment",
    "## Start of a session", "must a later agent act on it", "what the user tried and liked", "Write HANDOFF.md whole only at the end of a stage",
    "`.ok/journal.md`", "mark.py --empty-journal", "`.ok/briefs/<kind>.md`", "A brief is at most 12 lines",
    "`.ok/reports/<task id>_<short name>.md`", "at most 8 lines", "budget of tool calls",
    "in 1 answer, as parallel tool calls", "Do not answer a notice that changes nothing",
    "Report only when you need the user's input", "`MARK_OK` or `MARK_FAILED <why>`",
    "Say it as you would say it out loud.", "Use the words that people say, in short sentences.",
    "A person with no background understands it.", "no source, no reason, no file path and no task number until the user asks",
    "Use a name for it only when the user used it first or agreed to it.", "Do not repeat an open ask in a later message",
    "Never write \"Needs your input: Nothing\".", "Give few choices, at most 5, the best first.", "It holds no ask and no old news.",
    "Good: \"Which icon do you like?\"",
    "counts of tests that passed", "recommended option first",
    "`.ok/tools/`", "OK or FAILED", "`Time sinks:`", "`.ok/stats.jsonl`", "python .ok/tools/agent_stats.py --totals",
    "After every 5 finished workers", "Do not read transcripts yourself",
    "\"Nothing stands out\" is a good answer", "When you do not agree, do nothing", "only for a finding that you acted on",
    "`.ok/notes_changes.md` and 1 `.ok/notes_<provider>.md` per outside provider", "In the turn that you change the way of work on your own",
    "`python .ok/tools/notes.py add change --saw", "`run_provider.py` adds the row of each outside run itself", "Never write a row later from memory.",
    "`python .ok/tools/notes.py open` at the start of a session, after every 5 finished workers and at `/ok-stop`",
    "also in the middle of a stage", "`notes.py set <change|provider> <#> <yes|partly|no|cannot>",
    "Search `.ok/scratch/` and `.ok/progress/` with an explicit path",
    "## Get better", "with no request from the user", "**A start file grows**", "topic file that WORKER.md names",
    "**A kind of task goes wrong again**", "Start a research worker", "at most 5 changes", "Undo a change that did not help",
)
lacks("templates/RULES.md", r"Stats findings", r"hard worker runs at high", r"renumber the stages and their tasks at once", r"clean `\.ok/`", r"\bOpus\b", r"\bSonnet\b", r"\bFable\b", r"\bHaiku\b", r"\bAgent\b", r"SendMessage", r"AskUserQuestion",
      r"subagent_type", r"run_in_background", r"\bClaude\b", r"\bCodex\b", r"\bAstra\b", r"\bNeon\b", r"\bgpt-", r"\bgemini")
holds(
    "templates/hosts/claude.md",
    "| Light |", "| Default | Each other task | `model: opus`, `effort: medium` |", "| Hard |", "`model: opus`, `effort: high`",
    "`model: sonnet`, `effort: medium`", "`model: fable`", "Only when HANDOFF.md \"Workers\" says that the user allows Fable",
    "The Fable question of `/ok-init`", "HANDOFF.md \"Workers\" holds only what the user changed.",
    "names the `model` and the `effort` of \"Models\"", "`subagent_type: fork`", "The `description` of the `Agent` call is the worker's title.",
    "`run_in_background: true`", "`SendMessage`", "`AskUserQuestion`", "recommended option first",
    "Put nothing into Claude memory.", "## What the user sees", "Okay pane",
    "The modal takes at most 4 questions per call.", "Use as few modals as the tool allows.", "set `multiSelect`",
    "`.ok/stages.md` in its Stages tab", "`/ok-init`, `/ok-continue`, `/ok-rules` and `/ok-stop`", "at 150,000 tokens of context or more", "`CLAUDE.md` at the root",
    "the user can allow `Edit(.ok/progress/**)` and `Write(.ok/reports/**)` in the project's `.claude/settings.local.json`",
    "`[U]` in bold and as \"your turn\"", "the live card of the worker that ` @<worker title>` names",
    "`<progress-file>` and `<report-file>` blocks", "These blocks are the start block of WORKER.md.",
    "`subagent_type: ok-worker` is the default", "`ok-worker-mcp` is for a worker that needs an MCP tool",
    "`general-purpose` for a worker that needs a skill", "in `~/.claude/agents/`", "use `general-purpose` for that call",
)
holds("templates/agents/ok-worker.md", "name: ok-worker\n", "tools: Read, Edit, Write, Grep, Glob, Bash, WebFetch, WebSearch")
holds("templates/agents/ok-worker-mcp.md", "name: ok-worker-mcp\n", "disallowedTools: Agent, Skill", "1 ToolSearch call")
lacks("templates/agents/ok-worker-mcp.md", r"\ntools:")
for path in ["templates/agents/ok-worker.md", "templates/agents/ok-worker-mcp.md"]:
    lacks(path, r"\bUnity\b", r"Qualia")
for path in ["templates/RULES.md", "templates/HANDOFF.md", "templates/WORKER.md"]:
    lacks(path, r"(?i)\bpane\b", r"Stages tab", r"\bmodals?\b", r"AskUserQuestion", r"\bcards?\b", r"progress-file", r"report-file", r"\bhooks?\b")
holds("templates/RULES.md", "Its brief or its start block names that path.", "The user sees the plan in `.ok/stages.md`")
holds("templates/HANDOFF.md", "Ask each one as the host file says")
for host in ["claude"]:
    lines = text(f"templates/hosts/{host}.md").splitlines()
    if len(lines) > 45:
        failures.append(f"templates/hosts/{host}.md: {len(lines)} lines, more than 45")
    for part in ["## Start a worker", "## Models", "## Resume a worker", "## Ask the user", "## What the user sees", "## Project files", "## Limits"]:
        if part not in lines:
            failures.append(f"templates/hosts/{host}.md: misses {part!r}")
for path in ["templates/RULES.md", "templates/WORKER.md", "templates/HANDOFF.md", "templates/stages.md", "templates/journal.md",
             "templates/hosts/claude.md",
             "templates/briefs/review.md", "templates/briefs/design.md", "templates/briefs/build.md", "templates/briefs/research.md", "prompts/ok-init.md", "prompts/ok-continue.md", "prompts/ok-rules.md", "prompts/ok-stop.md"]:
    lacks(path, r"\bUnity\b", r"C#", r"Qualia", r"\bagy\b", r"Antigravity", r"ding\.sh", r"\bcards\b")

holds(
    "templates/WORKER.md",
    "## Rules", "files that your brief says you own", "**Tests**", "**Run what your change can touch**",
    "**Fix your own errors**", "**No workers of your own**", "**No extra files**", "`.ok/scratch/`", "**No heredocs for code**", "**Unverified claims**",
    "## Tools", "## Progress file", "Your brief or your start block names your progress file",
    "`Result:`", "`Changes:`", "`Verify:`", "`Open risks:`", "`Time sinks:`",
    "the path that your brief or your start block names", "`.ok/reports/<task id>_<short name>.md`", "at most 8 lines", "## Budget", "budget of tool calls",
)
holds("templates/journal.md", "# Journal:")
mark_source = text("tools/mark.py")
if f'JOURNAL_HEADER = "{text("templates/journal.md").strip()}"' not in mark_source:
    failures.append("templates/journal.md: its header is not the JOURNAL_HEADER of tools/mark.py")
for kind in ["review", "design", "build", "research"]:
    brief = text(f"templates/briefs/{kind}.md")
    if len(brief.splitlines()) > 25:
        failures.append(f"templates/briefs/{kind}.md: {len(brief.splitlines())} lines, more than 25")
    for part in ["## Read", "## Steps", "## Done when"]:
        if part not in brief:
            failures.append(f"templates/briefs/{kind}.md: misses {part!r}")
holds(
    "templates/HANDOFF.md",
    "## Start checks", "## Where to find things", "## Project rules", "## Tools", "## Current State (<date>)",
    "No task has started yet", "**Next**: <the first task to start", "## Task notes", "`.ok/notes_*.md`", "python .ok/tools/notes.py",
    "## Parked findings", "## Open questions for the user", "agent_stats.py",
    "## Workers", "`.ok/hosts/<host>.md` \"Models\" gives the defaults", "the user's answer to the Fable question", "`.ok/hosts/`", "`.ok/providers/`",
    "## Project rules of the user", "## Project rules of the agent", "`--renumber`",
)
lacks("templates/HANDOFF.md", r"Stats findings")
for path in ["prompts/ok-init.md", "prompts/ok-rules.md"]:
    holds(path, "`{{plugin}}/tools/notes.py` to `.ok/tools/notes.py`", "python .ok/tools/notes.py init")
for path in ["prompts/ok-continue.md", "prompts/ok-stop.md"]:
    holds(path, "`python .ok/tools/notes.py open`", "Fill each row that it marks `ready`, as RULES.md \"Get better\" says.")
holds("prompts/ok-rules.md", "HANDOFF.md \"Stats findings\": move each line into `.ok/notes_changes.md`")
holds("prompts/ok-retro.md", "`.ok/notes_*.md`", "Add the counts of line 3 of each note file")
holds("templates/retro/README.md", "`.ok/notes_*.md`")
holds("templates/retro/briefs/okay.md", "`.ok/notes_*.md`")
holds("templates/stages.md", "## S1 ", "## S2 ", "- [ ] T1.1", "- [u] T2.2", "<one short note for the user, optional>")
lacks("templates/stages.md", r"Remove these", r"Marks:", r"@<worker title>")
holds("templates/RULES.md", "A rule or a note for agents goes into HANDOFF.md, never into the plan.")
lacks("prompts/ok-init.md", r"one line that says no work is planned")
holds("templates/gitignore", "progress/", "scratch/", "reports/", "stats.jsonl")
lacks("templates/gitignore", r"journal")

holds(
    "prompts/ok-init.md",
    "{{args}}", "{{plugin}}/templates/RULES.md", "as your host file says: 3 to 5 questions", "recommended option first",
    "How to build, run and test", "What \"done\" means", "must not be touched or disturbed", "Git:",
    "`{{plugin}}/templates/RULES.md` to `.ok/RULES.md`", "`{{plugin}}/templates/gitignore` to `.ok/.gitignore`",
    "`{{plugin}}/tools/agent_stats.py` to `.ok/tools/agent_stats.py`", "word for word",
    CLAUDE_LINE, "Never invent a build command, a test or a rule", "\"Open questions for the user\"",
    "Drop each rule that RULES.md now holds",
    "write them into `.ok/stages.md`", "When the user's doc has clear parts", "Else plan the stages yourself",
    "Stage 1 is small and ready to start", "Start no work. Spawn no worker.",
    "type `/ok-continue`", "no task has started yet", "names the first task to start",
    "the user's answers as project rules", "the questions that are still open", "Nothing that matters stays only in this conversation",
    "Report as RULES.md \"Reports to the user\" says: very short, in the words that people say.",
    "Write the questions and options in the words that people say", "What the user must do: the go to start", "Say where the user now sees the plan, as your host file says in \"What the user sees\".",
    "Ask the user each question of this command as its \"Ask the user\" section says.",
    "Add this line to the instruction file of the project that your host file names in \"Project files\"",
    "add the one line that your host file gives in \"Project files\"",
    "stop and wait for the user's go", "Do not edit a settings file yourself",
    "A **new project** is empty", "An **established project** has code that builds and runs",
    "**An established project, and the user asked for a piece of work**", "ask only about that work",
    "**An established project, and the user named no work**", "\"Only set up, I name the work later\"",
    "**A new project**: the recommended first option is \"Core systems and tools first\"",
    "Plan no stage for core systems or tools", "When the user named no work, plan no stage",
)
if text("prompts/ok-init.md").count("Do not offer \"Core systems and tools first\"") != 2:
    failures.append("prompts/ok-init.md: both established cases must say: Do not offer \"Core systems and tools first\"")
holds(
    "prompts/ok-continue.md",
    "{{args}}", "If `.ok/HANDOFF.md` does not exist", "`/ok-init", "Read `.ok/RULES.md`, `.ok/HANDOFF.md`, `.ok/journal.md` and `.ok/stages.md`, in this order",
    "\"Start of a session\"", "start checks in HANDOFF.md", "Continue from HANDOFF.md \"Current State\"",
    "When no task has started yet", "the first stage and its tasks", "wait for the go", "already say to start, start the first task at once",
    "When the plan holds no task", "what the work is",
    "Report as RULES.md \"Reports to the user\" says: very short, in the words that people say", "{{plugin}}/templates/RULES.md", "`/ok-rules`",
    "Also read `.ok/hosts/<host>.md` of your host",
)
holds(
    "prompts/ok-rules.md",
    "If the folder `.ok/` does not exist", "`/ok-init`", "`{{plugin}}/templates/RULES.md` to `.ok/RULES.md`",
    "`{{plugin}}/tools/agent_stats.py` to `.ok/tools/agent_stats.py`", "Do not touch `.ok/HANDOFF.md`",
    "at most 3 lines", "follow it from now on",
    "`{{plugin}}/tools/mark.py` to `.ok/tools/mark.py`", "`{{plugin}}/templates/journal.md`", "`.ok/reports/`",
    "`{{plugin}}/templates/briefs`", "\"Report\" and \"Budget\" sections",
    "`{{plugin}}/tools/run_provider.py` to `.ok/tools/run_provider.py`",
    "`{{plugin}}/templates/hosts/claude.md` to `.ok/hosts/claude.md`",
    "Never overwrite or delete a file in `.ok/providers/`", "HANDOFF.md \"Workers\": when it is missing",
)
holds(
    "prompts/ok-init.md",
    "`{{plugin}}/tools/mark.py` to `.ok/tools/mark.py`", "`{{plugin}}/templates/journal.md` to `.ok/journal.md`",
    "`{{plugin}}/templates/briefs` to `.ok/briefs`", "`.ok/reports/`",
    "Read `{{plugin}}/templates/hosts/<host>.md`", "your host file says how many questions 1 round holds",
    "Always ask these 2 questions about the workers too, in the first round", "**Fable**: the Fable question of your host file \"Models\".",
    "HANDOFF.md \"Project rules of the user\"",
    "a new project starts with no outside provider", "Do you want more workers from other companies, through their CLI tool?",
    "\"No, only the models of my host (Recommended)\"", "except the provider JSON of the host",
    "sends the project text of each task to <company>", "What is it good at, and when can a worker use it?",
    "This question is the 1 time that you say that the project text goes to that company.",
    "`{{plugin}}/tools/run_provider.py` to `.ok/tools/run_provider.py`",
    "`{{plugin}}/templates/hosts/claude.md` to `.ok/hosts/claude.md`",
    "The provider JSON of the host to `.ok/providers/`", "only those that the user picked in step 2",
    "from `{{plugin}}/providers/codex.sh`", "as `{{plugin}}/docs/providers.md` says",
    "Run `python .ok/tools/run_provider.py check` 1 time", "HANDOFF.md \"Workers\" does not name it",
    "HANDOFF.md \"Workers\" holds the answer to the Fable question",
    "Do not say it again.", "If `check` failed for a provider",
)
lacks("prompts/ok-init.md", r"\bnative\b", r"hard worker and the light worker")
holds("prompts/ok-stop.md", "{{args}}", "Start no new worker", "Wait for each running worker to end", "mark.py --empty-journal", "Play the sound", "`/ok-continue`")
holds("prompts/ok-rules.md", "still holds a \"Hard worker\" column", "ask the user the Fable question of \"Models\"", "split it into the 2 sections")
holds("prompts/ok-continue.md", "ask the user what the work is, as your host file says")
holds("prompts/ok-rules.md", "the file in `{{plugin}}/providers/` whose `host` is your host")
holds("prompts/ok-rules.md", "When your host is `claude`: `{{plugin}}/templates/agents/ok-worker.md`", "after `mkdir -p ~/.claude/agents`",
      "add each line of `{{plugin}}/templates/gitignore` that it lacks")
holds("prompts/ok-init.md", "When your host is `claude`: `{{plugin}}/templates/agents/ok-worker.md`", "`{{plugin}}/templates/agents/ok-worker-mcp.md` to `~/.claude/agents/`")

for path in ["templates/RULES.md", "templates/WORKER.md", "templates/hosts/claude.md", "prompts/ok-init.md", "prompts/ok-continue.md",
             "prompts/ok-stop.md", "prompts/ok-retro.md"]:
    lacks(path, r"ASD-STE100", r"ELI5", r"\*\*Needs your input\*\*")
for path in ["prompts/ok-init.md", "prompts/ok-continue.md", "prompts/ok-rules.md", "prompts/ok-stop.md"]:
    lacks(path, r"AskUserQuestion", r"\bmodals?\b", r"multiSelect", r"\bpane\b", r"settings\.local")
    for named in re.findall(r"\{\{plugin\}\}/([\w./-]+[\w])", text(path)):
        if not os.path.exists(os.path.join(PLUGIN, named)):
            failures.append(f"{path}: names {named}, which the plugin does not have")
holds("prompts/ok-rules.md", "Delete `.ok/hosts/codex.md` and `.ok/tools/codex_stats.py` of the project when they exist.")
for path in ["prompts/ok-init.md", "prompts/ok-continue.md", "prompts/ok-rules.md", "prompts/ok-stop.md"]:
    leftover = set(re.findall(r"\{\{(\w+)\}\}", text(path))) - {"plugin", "args"}
    if leftover:
        failures.append(f"{path}: unknown placeholders {sorted(leftover)}")

for line in failures:
    print(line)
print("TEXTS_OK" if not failures else f"TEXTS_FAILED {len(failures)}")
sys.exit(1 if failures else 0)
