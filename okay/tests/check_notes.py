import json
import os
import shutil
import subprocess
import sys
import tempfile
import time
from datetime import datetime, timedelta, timezone

PLUGIN = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
NOTES = os.path.join(PLUGIN, "tools", "notes.py")
RUNNER = os.path.join(PLUGIN, "tools", "run_provider.py")
FAKE = r'''import os, sys
model, effort, prompt, out = sys.argv[1:5]
if model == "broken":
    sys.exit(1)
open(os.path.join(out, "answer.md"), "w", encoding="utf-8").write("OK")
'''
EMPTY = "So far: 0 rows. Yes 0, partly 0, no 0, cannot be measured 0, open 0."
failures = []


def check(name, actual, expected):
    if actual != expected:
        failures.append(f"{name}: got {actual!r}, want {expected!r}")


def read(path):
    with open(path, encoding="utf-8") as file:
        return file.read()


def write(path, text):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w", encoding="utf-8", newline="\n") as file:
        file.write(text)


def run(script, root, *args):
    done = subprocess.run([sys.executable, script, "--root", root, *args], capture_output=True, text=True, encoding="utf-8")
    lines = done.stdout.strip().splitlines()
    return (lines[-1] if lines else done.stderr.strip()[-300:]), lines


def notes(root, *args):
    return run(NOTES, root, *args)


def rows_of(root, kind):
    found = []
    for line in read(os.path.join(root, ".ok", f"notes_{kind}.md")).splitlines():
        cells = [one.strip() for one in line.strip().strip("|").split("|")]
        if line.startswith("|") and cells[0].isdigit():
            found.append(cells)
    return found


def line3(root, kind):
    return read(os.path.join(root, ".ok", f"notes_{kind}.md")).splitlines()[2]


def stats(root, name, ends):
    lines = [json.dumps({"title": f"T9.{index} Later work", "end": end.isoformat().replace("+00:00", "Z")}) for index, end in enumerate(ends)]
    with open(os.path.join(root, ".ok", name), "a", encoding="utf-8", newline="\n") as file:
        file.write("\n".join(lines) + "\n")


root = tempfile.mkdtemp(prefix="tmp_t821_")
write(os.path.join(root, ".ok", "providers", "fake.py"), FAKE)
write(os.path.join(root, ".ok", "providers", "fake.json"), json.dumps({"about": "A fake.", "script": "fake.py", "models": {"quick": ["high"], "plain": ["low"], "broken": ["low"]}}))
write(os.path.join(root, ".ok", "providers", "claude.json"), json.dumps({"about": "The host.", "host": "claude", "models": {"opus": ["high"]}}))
write(os.path.join(root, "prompt.md"), "Say OK.\n")

last, lines = notes(root, "init")
check("init last line", last, "NOTES_OK")
check("init makes changes and scripted providers", lines[0], "made notes_changes.md, notes_fake.md")
check("init no host file", os.path.exists(os.path.join(root, ".ok", "notes_claude.md")), False)
check("init line 3 changes", line3(root, "changes"), EMPTY)
check("init line 3 fake", line3(root, "fake"), EMPTY)
check("init again", notes(root, "init")[1][0], "all note files exist")

last, lines = notes(root, "add", "change", "--saw", "Checks built the game again | 45 s", "--changed", "The check skips a fresh build")
check("add change", lines, ["changes #1 open", "NOTES_OK"])
notes(root, "add", "change", "--when", "2026-01-01 10:00", "--saw", "Old finding", "--changed", "Old fix")
rows = rows_of(root, "changes")
check("change rows", [row[0] for row in rows], ["1", "2"])
check("change pipe kept out", rows[0][2], "Checks built the game again / 45 s")
check("change worth open", rows[0][4], "Open")
check("change line 3", line3(root, "changes"), "So far: 2 rows. Yes 0, partly 0, no 0, cannot be measured 0, open 2.")
check("add change needs both", notes(root, "add", "change", "--saw", "x")[0], "NOTES_FAILED a change needs --saw and --changed")

for model, effort, title in [("quick", "high", "T1.1 Room ideas"), ("plain", "low", "T1.1 Room ideas"), ("broken", "low", "T1.1 Room ideas"), ("quick", "high", "T1.2 Sound recipes")]:
    last, lines = run(RUNNER, root, "run", "fake", model, effort, os.path.join(root, "prompt.md"), "--title", title)
    check(f"runner last line {model} {title}", last.split()[0], "EXT_FAILED" if model == "broken" else "EXT_OK")
check("runner note line", lines[-2], "NOTE fake #2 open")
rows = rows_of(root, "fake")
check("fake rows", [(row[0], row[2], row[3], row[4]) for row in rows],
      [("1", "3, 1 failed", "quick high, plain low, broken low", "T1.1 Room ideas"), ("2", "1", "quick high", "T1.2 Sound recipes")])
check("fake line 3", line3(root, "fake"), "So far: 2 rows. Yes 0, partly 0, no 0, cannot be measured 0, open 2.")

write(os.path.join(root, ".ok", "notes_old.md"), "# Old notes\n\n| When | Worth |\n| :--- | :--- |\n| 12-01 | Yes |\n")
last, lines = notes(root, "open")
check("open before work", last, "NOTES_OK 4 open, 0 ready")
check("open skips old form", "notes_old.md: old form with no # column, skipped" in lines, True)
check("open counts other runs only", [line.split(":")[0] for line in lines if line.startswith("fake #1 ")], ["fake #1 0h 1 workers"])
check("open old row has all workers", any(line.startswith("changes #2 ") and " 4 workers" in line for line in lines), True)

later = datetime.now(timezone.utc) + timedelta(hours=1)
stats(root, "stats.jsonl", [later] * 3)
stats(root, "stats_outside.jsonl", [later] * 2)
last, lines = notes(root, "open")
check("open after work", last, "NOTES_OK 4 open, 4 ready")
check("open ready line", any(line.startswith("changes #1 0h ") and line.endswith("ready: The check skips a fresh build") for line in lines), True)

check("set yes", notes(root, "set", "change", "1", "yes", "a small check takes 15 s")[1], ["changes #1 yes", "NOTES_OK"])
check("set worth cell", rows_of(root, "changes")[0][4], "Yes: a small check takes 15 s")
notes(root, "set", "changes", "2", "cannot", "no number for it")
check("set line 3", line3(root, "changes"), "So far: 2 rows. Yes 0, partly 0, no 0, cannot be measured 0, open 2.".replace("Yes 0", "Yes 1").replace("cannot be measured 0", "cannot be measured 1").replace("open 2", "open 0"))
check("set provider", notes(root, "set", "fake", "1", "partly", "2 rooms stayed", "--used", "5 rooms with changes")[0], "NOTES_OK")
check("set provider cells", rows_of(root, "fake")[0][5:], ["5 rooms with changes", "Partly: 2 rooms stayed"])
check("set no used on a change", notes(root, "set", "change", "1", "no", "x", "--used", "y")[0], "NOTES_FAILED --used is only for a provider row")
check("set bad worth", notes(root, "set", "change", "1", "great", "x")[0], "NOTES_FAILED worth must be one of yes, partly, no, cannot")
check("set no words", notes(root, "set", "change", "1", "no", " ")[0], "NOTES_FAILED say in a few words what it brought")
check("set missing row", notes(root, "set", "change", "9", "no", "x")[0], "NOTES_FAILED notes_changes.md has no row #9")
check("set missing file", notes(root, "set", "codex", "1", "no", "x")[0], "NOTES_FAILED no file notes_codex.md")
check("bad name", notes(root, "set", "../x", "1", "no", "x")[0], "NOTES_FAILED bad name '../x': use change or a provider name like codex")

run(RUNNER, root, "run", "fake", "quick", "high", os.path.join(root, "prompt.md"), "--title", "T1.1 Room ideas")
check("a set row gets no more runs", [(row[0], row[2], row[4]) for row in rows_of(root, "fake")],
      [("1", "3, 1 failed", "T1.1 Room ideas"), ("2", "1", "T1.2 Sound recipes"), ("3", "1", "T1.1 Room ideas")])

lock = os.path.join(root, ".ok", "scratch", "notes.lock")
write(lock, "")
os.utime(lock, (time.time() - 120, time.time() - 120))
check("stale lock", notes(root, "add", "change", "--saw", "a", "--changed", "b")[1], ["changes #3 open", "NOTES_OK"])
check("lock removed", os.path.exists(lock), False)

alone = tempfile.mkdtemp(prefix="tmp_t821_")
shutil.copy(RUNNER, os.path.join(alone, "run_provider.py"))
last, lines = run(os.path.join(alone, "run_provider.py"), root, "run", "fake", "quick", "high", os.path.join(root, "prompt.md"), "--title", "T1.3 Alone")
check("runner with no notes.py", (lines[-2], last.split()[0]), ("NOTES_MISSING no notes.py next to run_provider.py: /ok-rules copies it", "EXT_OK"))

check("no .ok", subprocess.run([sys.executable, NOTES, "open"], cwd=alone, capture_output=True, text=True).stdout.strip().splitlines()[-1],
      "NOTES_FAILED no .ok folder here or above. Run from the project or give --root")

for folder in (root, alone):
    shutil.rmtree(folder, ignore_errors=True)
sys.stdout.reconfigure(encoding="utf-8")
for line in failures:
    print(line)
print("NOTES_TESTS_OK" if not failures else f"NOTES_TESTS_FAILED {len(failures)}")
sys.exit(1 if failures else 0)
