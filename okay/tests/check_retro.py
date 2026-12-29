import json
import os
import re
import subprocess
import sys
import tempfile
from datetime import datetime

PLUGIN = os.path.abspath(sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(__file__), ".."))
TOOL = os.path.join(PLUGIN, "tools", "user_messages.py")
MARK = "The user sent a new message while you were working:"
TYPED = "stop and show me the page first"
PLANTED = "this text sits in a tool call"
LATE = "2026-05-02T23:30:00.000Z"
failures = []


def text(path):
    with open(os.path.join(PLUGIN, path), encoding="utf-8") as file:
        return file.read()


def local(stamp):
    return datetime.fromisoformat(stamp.replace("Z", "+00:00")).astimezone().strftime("%Y-%m-%d %H:%M")


def reminder(typed):
    return f"<system-reminder>\n{MARK}\n{typed}\n\nThis is how Claude Code surfaces messages the user sends mid-turn.\n</system-reminder>"


def rows():
    stamp = "2026-05-02T10:0{}:00.000Z"
    return [
        {"type": "user", "timestamp": stamp.format(0), "message": {"role": "user", "content": "build the login form"}},
        {"type": "assistant", "timestamp": stamp.format(1), "message": {"content": [
            {"type": "text", "text": "Starting the form."},
            {"type": "tool_use", "id": "t1", "name": "Bash", "input": {"command": f"echo '{MARK}\n{PLANTED}'"}},
        ]}},
        {"type": "user", "timestamp": stamp.format(2), "message": {"content": [
            {"type": "tool_result", "tool_use_id": "t1", "content": f"{MARK}\n{PLANTED}"},
        ]}, "toolUseResult": {"stdout": f"{MARK}\n{PLANTED}"}},
        {"type": "attachment", "timestamp": stamp.format(3), "rendered": [{"content": [{"type": "text", "text": reminder(TYPED)}]}]},
        {"type": "api-request-blob", "message": {"role": "user", "content": [
            {"type": "tool_result", "tool_use_id": "t1", "content": "done"},
            {"type": "text", "text": reminder(TYPED)},
        ]}},
        {"type": "user", "timestamp": stamp.format(4), "isMeta": True, "message": {"content": [
            {"type": "text", "text": "# Okay: retro\n\nWhat the user added: look at the tests\n\n1. Read it."},
        ]}},
        {"type": "assistant", "timestamp": stamp.format(6), "message": {"content": [{"type": "text", "text": "Done."}]}},
        {"type": "user", "timestamp": stamp.format(7), "message": {"content": "[Request interrupted by user]"}},
        {"type": "user", "timestamp": LATE, "message": {"content": "one more thing late at night"}},
    ]


def run(args, cwd, env):
    done = subprocess.run([sys.executable, TOOL, *args], cwd=cwd, env=env, capture_output=True, text=True, encoding="utf-8")
    lines = done.stdout.strip().splitlines()
    return lines[-1] if lines else done.stderr.strip()


def corpus(out):
    body = ""
    for name in sorted(os.listdir(out)):
        if name.startswith("user_"):
            with open(os.path.join(out, name), encoding="utf-8") as handle:
                body += handle.read()
    return body


with tempfile.TemporaryDirectory() as temp:
    project = os.path.join(temp, "My Project")
    config = os.path.join(temp, "config")
    folder = os.path.join(config, "projects", re.sub(r"[^A-Za-z0-9]", "-", project))
    os.makedirs(project)
    os.makedirs(folder)
    with open(os.path.join(folder, "s1.jsonl"), "w", encoding="utf-8") as handle:
        handle.write("\n".join(json.dumps(row) for row in rows()) + "\n")
    env = dict(os.environ, CLAUDE_CONFIG_DIR=config)
    out = os.path.join(temp, "out")
    last = run([out], project, env)
    if last != "USER_MESSAGES_OK":
        failures.append(f"user_messages.py from the project folder: last line {last!r}")
    else:
        with open(os.path.join(out, "mid_work.txt"), encoding="utf-8") as handle:
            mid_work = [line for line in handle.read().splitlines() if line]
        if len(mid_work) != 1 or not mid_work[0].endswith(TYPED):
            failures.append(f"mid_work.txt must hold only the typed message once: {mid_work!r}")
        day = corpus(out)
        for part in ["build the login form", "[with /ok command] look at the tests", TYPED, f"### USER {local(LATE)}\none more thing"]:
            if part not in day:
                failures.append(f"the day files miss {part!r}")
        if PLANTED in day:
            failures.append("the day files hold the text of a tool call")
        if not os.path.exists(os.path.join(out, f"user_{local('2026-05-02T10:00:00.000Z')[:10]}.md")):
            failures.append("the first day file is not named by the local date")
        with open(os.path.join(out, "index.txt"), encoding="utf-8") as handle:
            index = handle.read().splitlines()
        if not index[0].startswith("# transcripts: ") or "mid_work=1" not in index[1]:
            failures.append(f"index.txt: {index[:2]!r}")
        with open(os.path.join(out, "turns.tsv"), encoding="utf-8") as handle:
            turns = [line.split("\t") for line in handle.read().splitlines()]
        kinds = [row[2] for row in turns[1:]]
        if kinds != ["typed", "mid work", "typed", "interrupt", "typed"]:
            failures.append(f"turns.tsv: 1 row per message, in order: {kinds!r}")
        elif turns[3][4] != "180" or turns[1][5] != "60":
            failures.append(f"turns.tsv: the waits are wrong: {turns[3]!r} {turns[1]!r}")
    last = run([os.path.join(temp, "out2")], temp, env)
    if not last.startswith("USER_MESSAGES_FAILED"):
        failures.append(f"user_messages.py with no transcripts: last line {last!r}")

retro_files = ["prompts/ok-retro.md"]
for base, _, names in os.walk(os.path.join(PLUGIN, "templates", "retro")):
    retro_files += [os.path.relpath(os.path.join(base, name), PLUGIN).replace("\\", "/") for name in names]
for path in retro_files:
    body = text(path)
    for pattern in [r"Qualia", r"\bUnity\b", r"\blevels?\b", r"\brooms?\b", r"\bAstra\b", r"\bNeon\b", r"\bagy\b", r"\bCodex\b",
                    r"\bOpus\b", r"\bSonnet\b", r"Claude Code does", r"ASD-STE100"]:
        if re.search(pattern, body):
            failures.append(f"{path}: must not hold {pattern!r}")
    if path.endswith(".md") and len(body.splitlines()) > 50:
        failures.append(f"{path}: {len(body.splitlines())} lines, more than 50")

prompt = text("prompts/ok-retro.md")
for part in ["{{args}}", "{{plugin}}/tools/user_messages.py", "cp -r {{plugin}}/templates/retro/. .ok/scratch/retro/", "USER_MESSAGES_FAILED",
             "Fable", "Hard", "Default", "ask 1 time", "the user's word on Fable", "Do you want the long list too?",
             "provider of `.ok/providers/`", "Ask no question", "_picks.md", "NOT DONE or BLOCKED runs 1 more time", "fewer than 10 sessions"]:
    if part not in prompt:
        failures.append(f"prompts/ok-retro.md: misses {part!r}")
leftover = set(re.findall(r"\{\{(\w+)\}\}", prompt)) - {"plugin", "args"}
if leftover:
    failures.append(f"prompts/ok-retro.md: unknown placeholders {sorted(leftover)}")
for named in re.findall(r"\{\{plugin\}\}/([\w./-]+[\w/])", prompt):
    if not os.path.exists(os.path.join(PLUGIN, named)):
        failures.append(f"prompts/ok-retro.md: names {named}, which the plugin does not have")
table = "\n".join(line for line in prompt.splitlines() if line.startswith("| "))
named_briefs = set(re.findall(r"`(\w+\.md)`", table))
shipped = set(os.listdir(os.path.join(PLUGIN, "templates", "retro", "briefs")))
if named_briefs != shipped:
    failures.append(f"prompts/ok-retro.md: briefs {sorted(named_briefs ^ shipped)} are not both in the table and in templates/retro/briefs")
page = text("templates/retro/page.html")
for pattern in [r"https?://", r"<link\b", r"<script\b", r"<img\b", r"@import"]:
    if re.search(pattern, page):
        failures.append(f"templates/retro/page.html: must not hold {pattern!r}")
for part in ['id="cheat"', ">Do<", ">Stop<", ">Next project<", ">This project<", 'id="short"', "<details>", 'id="pick"', "P1", "Case:",
             "prefers-color-scheme: dark"]:
    if part not in page:
        failures.append(f"templates/retro/page.html: misses {part!r}")
if page.rfind("<section") != page.find('<section id="pick"'):
    failures.append("templates/retro/page.html: the picks must be the last section")
for path in ["templates/retro/README.md", "templates/retro/briefs/choices.md"]:
    if "## Picks" not in text(path) or "Give no pick a title." not in text(path):
        failures.append(f"{path}: misses the Picks line")
if "Show 5, the best first." not in text("templates/retro/briefs/page.md"):
    failures.append("templates/retro/briefs/page.md: misses 'Show 5, the best first.'")
if "name: 'ok-retro'" not in text("hooks/register.tsx") or "handOff($, 'ok-retro'" not in text("hooks/register.tsx"):
    failures.append("hooks/register.tsx: ok-retro is not registered as the other prompt commands")

for line in failures:
    print(line)
print("RETRO_OK" if not failures else f"RETRO_FAILED {len(failures)}")
sys.exit(1 if failures else 0)
