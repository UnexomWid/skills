import json
import os
import re
import sys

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
if not 80 <= len(rules) <= 110:
    failures.append(f"templates/RULES.md: {len(rules)} lines, not 80 to 110")

holds(
    "templates/RULES.md",
    "**Opus (latest version), effort high**", "`model: opus`, `effort: high`",
    "**Sonnet (latest version), effort medium**", "`model: sonnet`, `effort: medium`",
    "Never start a Fable subagent", "`subagent_type: fork`",
    "Read `.ok/WORKER.md` first.", "files it owns", "disjoint files",
    "then writes its test and sees it pass", "never loosens",
    "about 200,000 tokens", "`.ok/stages.md`", "`S<number>`", "`T<stage>.<number>`",
    "- [u] T1.5", "- [U] T1.6", "Change `[u]` to `[U]` at the moment",
    "## Start of a session", "Put nothing into Claude memory.", "must a later agent act on it", "what the user tried and liked", "Write HANDOFF.md whole only at the end of a stage",
    "`.ok/journal.md`", "mark.py --empty-journal", "`.ok/briefs/<kind>.md`", "A brief is at most 12 lines",
    "`.ok/reports/<task id>_<short name>.md`", "at most 8 lines", "budget of tool calls",
    "in 1 answer, as parallel tool calls", "Do not answer a notice that changes nothing",
    "Report only when you need the user's input", "`MARK_OK` or `MARK_FAILED <why>`",
    "**Done**: at most 3 lines", "**Now**: one line per running worker", "**Needs your input**: only what the user must do or decide, or \"Nothing\"",
    "counts of tests that passed", "`AskUserQuestion`", "recommended option first",
    "Write every report and every question to the user in ASD-STE100", "and ELI5",
    "`.ok/tools/`", "OK or FAILED", "`Time sinks:`", "`.ok/stats.jsonl`", "python .ok/tools/agent_stats.py --totals",
    "After every 5 finished workers", "Do not read transcripts yourself",
    "\"Nothing stands out\" is a good answer", "When you do not agree, do nothing", "only for a finding that you acted on",
    "Search `.ok/scratch/` and `.ok/progress/` with an explicit path",
    "## Get better", "with no request from the user", "**A start file grows**", "topic file that WORKER.md names",
    "**A kind of task goes wrong again**", "Start a research worker", "at most 5 changes", "Undo a change that did not help",
)
for path in ["templates/RULES.md", "templates/WORKER.md", "templates/HANDOFF.md", "templates/stages.md", "templates/journal.md",
             "templates/briefs/review.md", "templates/briefs/design.md", "templates/briefs/build.md", "templates/briefs/research.md", "prompts/ok-init.md", "prompts/ok-continue.md", "prompts/ok-rules.md"]:
    lacks(path, r"\bUnity\b", r"C#", r"Qualia", r"\bagy\b", r"Antigravity", r"ding\.sh", r"\bcards\b")

holds(
    "templates/WORKER.md",
    "## Rules", "files that your brief says you own", "**Tests**", "**Run what your change can touch**",
    "**Fix your own errors**", "**No extra files**", "`.ok/scratch/`", "**No heredocs for code**", "**Unverified claims**",
    "## Tools", "## Progress file", "`<progress-file>`",
    "`Result:`", "`Changes:`", "`Verify:`", "`Open risks:`", "`Time sinks:`",
    "`<report-file>`", "`.ok/reports/<task id>_<short name>.md`", "at most 8 lines", "## Budget", "budget of tool calls",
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
    "No task has started yet", "**Next**: <the first task to start", "## Task notes", "## Stats findings",
    "## Parked findings", "## Open questions for the user", "agent_stats.py",
)
holds("templates/stages.md", "## S1 ", "## S2 ", "- [ ] T1.1", "- [u] T2.2", "<one short note for the user, optional>")
lacks("templates/stages.md", r"Remove these", r"Marks:", r"@<worker title>")
holds("templates/RULES.md", "A rule or a note for agents goes into HANDOFF.md, never into the plan.")
lacks("prompts/ok-init.md", r"one line that says no work is planned")
holds("templates/gitignore", "progress/", "scratch/", "reports/", "stats.jsonl")
lacks("templates/gitignore", r"journal")

holds(
    "prompts/ok-init.md",
    "{{args}}", "{{plugin}}/templates/RULES.md", "`AskUserQuestion`", "3 to 5 questions", "recommended option first",
    "How to build, run and test", "What \"done\" means", "must not be touched or disturbed", "Git:",
    "`{{plugin}}/templates/RULES.md` to `.ok/RULES.md`", "`{{plugin}}/templates/gitignore` to `.ok/.gitignore`",
    "`{{plugin}}/tools/agent_stats.py` to `.ok/tools/agent_stats.py`", "word for word",
    CLAUDE_LINE, "Never invent a build command, a test or a rule", "\"Open questions for the user\"",
    "Drop each rule that RULES.md now holds",
    "write them into `.ok/stages.md`", "When the user's doc has clear parts", "Else plan the stages yourself",
    "Stage 1 is small and ready to start", "Start no work. Spawn no worker.",
    "type `/ok-continue`", "no task has started yet", "names the first task to start",
    "the user's answers as project rules", "the questions that are still open", "Nothing that matters stays only in this conversation",
    "very short, in 3 parts, in ASD-STE100 and ELI5", "Write the questions and options in ASD-STE100 and ELI5",
    "**Done**: at most 3 lines", "Stages tab of the Okay pane now shows `.ok/stages.md`",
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
    "very short, in 3 parts (Done, Now, Needs your input), in ASD-STE100 and ELI5", "{{plugin}}/templates/RULES.md", "`/ok-rules`",
)
holds(
    "prompts/ok-rules.md",
    "If the folder `.ok/` does not exist", "`/ok-init`", "`{{plugin}}/templates/RULES.md` to `.ok/RULES.md`",
    "`{{plugin}}/tools/agent_stats.py` to `.ok/tools/agent_stats.py`", "Do not touch `.ok/HANDOFF.md`",
    "at most 3 lines", "follow it from now on",
    "`{{plugin}}/tools/mark.py` to `.ok/tools/mark.py`", "`{{plugin}}/templates/journal.md`", "`.ok/reports/`",
    "`{{plugin}}/templates/briefs`", "\"Report\" and \"Budget\" sections",
)
holds(
    "prompts/ok-init.md",
    "`{{plugin}}/tools/mark.py` to `.ok/tools/mark.py`", "`{{plugin}}/templates/journal.md` to `.ok/journal.md`",
    "`{{plugin}}/templates/briefs` to `.ok/briefs`", "`.ok/reports/`",
)

for path in ["prompts/ok-init.md", "prompts/ok-continue.md", "prompts/ok-rules.md"]:
    for named in re.findall(r"\{\{plugin\}\}/([\w./-]+[\w])", text(path)):
        if not os.path.exists(os.path.join(PLUGIN, named)):
            failures.append(f"{path}: names {named}, which the plugin does not have")
    leftover = set(re.findall(r"\{\{(\w+)\}\}", text(path))) - {"plugin", "args"}
    if leftover:
        failures.append(f"{path}: unknown placeholders {sorted(leftover)}")

for line in failures:
    print(line)
print("TEXTS_OK" if not failures else f"TEXTS_FAILED {len(failures)}")
sys.exit(1 if failures else 0)
