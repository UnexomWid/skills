import os
import subprocess
import sys
import tempfile

MARK = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "tools", "mark.py")
PLAN = "# Plan\n## S1 First\nA note.\n- [ ] T1.1 Login form\n- [>] T1.2 Review @T1.2 Review\n- [ ] T1.10 Tenth\n- [ ] T1.3 Twice\n- [x] T1.3 Twice again\n"
failures = []


def run(folder, *args):
    done = subprocess.run([sys.executable, MARK, *args, "--plan", os.path.join(folder, "stages.md")], capture_output=True, text=True)
    return done.stdout.strip()


def read(path):
    with open(path, "rb") as file:
        return file.read().decode("utf-8")


def check(name, actual, expected):
    if actual != expected:
        failures.append(f"{name}: got {actual!r}, want {expected!r}")


def task_line(folder, task_id):
    return next(line for line in read(os.path.join(folder, "stages.md")).splitlines() if f" {task_id} " in f"{line} ")


def fresh(newline="\n"):
    folder = tempfile.mkdtemp()
    with open(os.path.join(folder, "stages.md"), "wb") as file:
        file.write(PLAN.replace("\n", newline).encode("utf-8"))
    return folder


folder = fresh()
for command, mark in [("start", ">"), ("done", "x"), ("block", "!"), ("todo", " "), ("user-due", "U"), ("user-later", "u")]:
    check(f"{command} output", run(folder, "T1.1", command), f"MARK_OK T1.1 {command}")
    check(f"{command} mark", task_line(folder, "T1.1"), f"- [{mark}] T1.1 Login form")
check("T1.10 untouched", task_line(folder, "T1.10"), "- [ ] T1.10 Tenth")

folder = fresh()
check("start with worker", run(folder, "T1.1", "start", "--worker", "T1.1 Login form"), "MARK_OK T1.1 start")
check("link on", task_line(folder, "T1.1"), "- [>] T1.1 Login form @T1.1 Login form")
run(folder, "T1.1", "block", "Login form: waits for a key")
check("new text and link off", task_line(folder, "T1.1"), "- [!] T1.1 Login form: waits for a key")
run(folder, "T1.2", "done", "--note", "see .ok/reports/T1.2_review.md")
check("link off on done", task_line(folder, "T1.2"), "- [x] T1.2 Review")
run(folder, "T1.2", "start")
check("start keeps no old link", task_line(folder, "T1.2"), "- [>] T1.2 Review")

journal = read(os.path.join(folder, "journal.md")).splitlines()
check("journal header", journal[0].startswith("# Journal"), True)
check("journal lines", len(journal), 5)
check("journal note", journal[3].endswith("T1.2 [x] done: see .ok/reports/T1.2_review.md"), True)
check("journal text", journal[2].endswith("T1.1 [!] block: Login form: waits for a key"), True)

check("missing id", run(folder, "T9.9", "done"), "MARK_FAILED T9.9 is not in the plan")
check("id 2 times", run(folder, "T1.3", "done"), "MARK_FAILED T1.3 is in the plan 2 times")
check("bad id", run(folder, "S1", "done"), "MARK_FAILED S1 is not a task id like T1.2")
check("empty journal", run(folder, "--empty-journal"), "MARK_OK journal emptied 4 lines")
check("journal kept header", read(os.path.join(folder, "journal.md")).splitlines(), [journal[0]])

folder = fresh("\r\n")
run(folder, "T1.1", "start", "New text", "--worker", "W")
text = read(os.path.join(folder, "stages.md"))
check("CRLF kept", text.count("\r\n"), PLAN.count("\n"))
check("CRLF no bare LF", text.replace("\r\n", "").count("\n"), 0)
check("CRLF line", "- [>] T1.1 New text @W\r\n" in text, True)
check("CRLF journal", read(os.path.join(folder, "journal.md")).replace("\r\n", "").count("\n"), 0)

folder = fresh("\r\n")
with open(os.path.join(folder, "stages.md"), "ab") as file:
    file.write(b"- [ ] T1.11 Bare\n")
check("LF line in CRLF plan", run(folder, "T1.11", "done"), "MARK_OK T1.11 done")
text = read(os.path.join(folder, "stages.md"))
check("LF line marked", "- [x] T1.11 Bare\r\n" in text, True)
check("LF line joins no line", "- [ ] T1.10 Tenth\r\n" in text, True)
check("LF line no bare LF", text.replace("\r\n", "").count("\n"), 0)

STAGES = "# Plan\n## S1 First\n- [ ] T1.1 a\n- [ ] T1.2 b\n\n## S2 Second\n- [ ] T2.1 c\n"
folder = tempfile.mkdtemp()
with open(os.path.join(folder, "stages.md"), "wb") as file:
    file.write(STAGES.encode("utf-8"))
check("add at stage end", run(folder, "T1.3", "add", "New task", "--note", "split from T1.2"), "MARK_OK T1.3 add")
check("add after", run(folder, "T1.4", "add", " Right after ", "--after", "T1.1"), "MARK_OK T1.4 add")
check("added lines", read(os.path.join(folder, "stages.md")),
      "# Plan\n## S1 First\n- [ ] T1.1 a\n- [ ] T1.4 Right after\n- [ ] T1.2 b\n- [ ] T1.3 New task\n\n## S2 Second\n- [ ] T2.1 c\n")
journal = read(os.path.join(folder, "journal.md")).splitlines()
check("add journal", [journal[1].endswith("T1.3 [ ] add: split from T1.2"), journal[2].endswith("T1.4 [ ] add: Right after")], [True, True])
check("add twice", run(folder, "T1.1", "add", "Again"), "MARK_FAILED T1.1 is in the plan already")
check("add no text", run(folder, "T1.5", "add"), "MARK_FAILED add needs the task text")
check("add no stage", run(folder, "T9.1", "add", "Lost"), "MARK_FAILED S9 is not in the plan")
check("add after missing", run(folder, "T1.6", "add", "Lost", "--after", "T1.9"), "MARK_FAILED T1.9 is in the plan 0 times")

folder = tempfile.mkdtemp()
with open(os.path.join(folder, "stages.md"), "wb") as file:
    file.write("# P\n## S1 A\n- [x] T1.1 a\n## S3 C\n- [>] T3.1 c @T3.1 c\n- [ ] T3.2 d\n## S2 B\nA note on T3.1.\n- [ ] T2.1 b\n".replace("\n", "\r\n").encode("utf-8"))
check("renumber", run(folder, "--renumber"), "MARK_OK renumbered S3->S2 S2->S3")
check("renumbered plan", read(os.path.join(folder, "stages.md")),
      "# P\n## S1 A\n- [x] T1.1 a\n## S2 C\n- [>] T2.1 c @T3.1 c\n- [ ] T2.2 d\n## S3 B\nA note on T3.1.\n- [ ] T3.1 b\n".replace("\n", "\r\n"))
check("renumber nothing", run(folder, "--renumber"), "MARK_OK renumbered nothing")

for line in failures:
    print(line)
print("MARK_TESTS_OK" if not failures else f"MARK_TESTS_FAILED {len(failures)}")
sys.exit(1 if failures else 0)
