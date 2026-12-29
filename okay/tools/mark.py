import argparse
import os
import re
import sys
from datetime import datetime

MARKS = {"start": ">", "done": "x", "block": "!", "todo": " ", "user-due": "U", "user-later": "u"}
JOURNAL_HEADER = "# Journal: one line per task start, end or block since the last handoff: time, task id, mark, result, what a later agent must know."
TASK = re.compile(r"^(\s*[-*+]\s+\[).?(\]\s?)(T\d+\.\d+)(?=\s|$)(.*)$")
LINK = re.compile(r"\s+@[^@]*$")


def fail(why):
    print(f"MARK_FAILED {why}")
    sys.exit(1)


def ok_folder(given):
    if given:
        return os.path.abspath(given)
    here = os.getcwd()
    while True:
        if os.path.isdir(os.path.join(here, ".ok")):
            return os.path.join(here, ".ok")
        parent = os.path.dirname(here)
        if parent == here:
            fail("no .ok folder here or above")
        here = parent


def read_text(path):
    with open(path, "rb") as file:
        raw = file.read()
    bom = raw.startswith(b"\xef\xbb\xbf")
    text = raw.decode("utf-8-sig")
    return text, bom, "\r\n" if "\r\n" in text else "\n"


def write_text(path, text, bom):
    with open(path, "wb") as file:
        file.write((b"\xef\xbb\xbf" if bom else b"") + text.encode("utf-8"))


def split_lines(text, newline):
    lines = text.replace("\r\n", "\n").split("\n")
    ends_open = lines[-1] == ""
    return (lines[:-1] if ends_open else lines), ends_open


def join_lines(lines, newline, ends_open):
    return newline.join(lines) + (newline if ends_open else "")


def marked(line, mark, text, worker):
    found = TASK.match(line)
    rest = found.group(4)
    link = LINK.search(rest)
    old_worker = link.group(0).strip()[1:] if link else ""
    body = (LINK.sub("", rest).strip() if text is None else text.strip())
    if mark == ">":
        title = worker if worker is not None else old_worker
        body = f"{body} @{title.strip()}" if title.strip() else body
    spaced = f" {body}" if body else ""
    return f"{found.group(1)}{mark}{found.group(2)}{found.group(3)}{spaced}"


def journal_line(task_id, command, mark, note, task_text):
    stamp = datetime.now().strftime("%Y-%m-%d %H:%M")
    words = (note or task_text).strip()
    head = f"- {stamp} {task_id} [{mark}] {command}"
    return f"{head}: {words}" if words else head


def add_journal(path, line, fallback_newline):
    if os.path.isfile(path):
        text, bom, newline = read_text(path)
        if "\n" not in text:
            newline = fallback_newline
        lines, _ = split_lines(text, newline)
    else:
        bom, newline, lines = False, fallback_newline, [JOURNAL_HEADER]
    lines.append(line)
    write_text(path, join_lines(lines, newline, True), bom)


def empty_journal(path):
    if not os.path.isfile(path):
        write_text(path, JOURNAL_HEADER + "\n", False)
        return 0
    text, bom, newline = read_text(path)
    lines, _ = split_lines(text, newline)
    kept = [line for line in lines if not line.startswith("- ")]
    write_text(path, join_lines(kept or [JOURNAL_HEADER], newline, True), bom)
    return len(lines) - len(kept)


def insert_at(lines, task_id, after):
    if after:
        hits = [index for index, line in enumerate(lines) if (found := TASK.match(line)) and found.group(3) == after]
        if len(hits) != 1:
            fail(f"{after} is in the plan {len(hits)} times")
        return hits[0] + 1
    stage = "S" + task_id[1:].split(".")[0]
    head = next((index for index, line in enumerate(lines) if re.match(rf"^##\s+{stage}(\s|$)", line)), None)
    if head is None:
        fail(f"{stage} is not in the plan")
    end = head + 1
    while end < len(lines) and not lines[end].startswith("## "):
        end += 1
    while end > head + 1 and not lines[end - 1].strip():
        end -= 1
    return end


STAGE = re.compile(r"^(##\s+)S(\d+)(?=\s|$)")


def renumber(lines):
    moves, number, old = [], 0, None
    for index, line in enumerate(lines):
        head = STAGE.match(line)
        if head:
            number += 1
            old = head.group(2)
            lines[index] = f"{head.group(1)}S{number}{line[head.end():]}"
            if old != str(number):
                moves.append(f"S{old}->S{number}")
            continue
        task = TASK.match(line)
        if task and old is not None and old != str(number):
            stage, rest = task.group(3)[1:].split(".")
            if stage == old:
                lines[index] = f"{line[:task.start(3)]}T{number}.{rest}{line[task.end(3):]}"
    return moves


def main():
    parser = argparse.ArgumentParser(description="Set the mark of one task in .ok/stages.md and add a line to .ok/journal.md.")
    parser.add_argument("task_id", nargs="?")
    parser.add_argument("mark", nargs="?", choices=sorted(MARKS) + ["add"])
    parser.add_argument("text", nargs="?", help="new task text after the id")
    parser.add_argument("--after", help="with add: the task id that the new task follows; default: the end of its stage")
    parser.add_argument("--worker", help="worker title for the @ link on start")
    parser.add_argument("--note", help="what the journal line says")
    parser.add_argument("--empty-journal", action="store_true", help="remove every journal line and keep the header")
    parser.add_argument("--renumber", action="store_true", help="number the stages 1, 2, 3 in file order, and their tasks with them")
    parser.add_argument("--ok", help="the .ok folder; default: the nearest one up from here")
    parser.add_argument("--plan", help="the plan file; default: <ok>/stages.md. The journal is journal.md next to it")
    args = parser.parse_args()

    plan = os.path.abspath(args.plan) if args.plan else os.path.join(ok_folder(args.ok), "stages.md")
    journal = os.path.join(os.path.dirname(plan), "journal.md")

    if args.empty_journal:
        removed = empty_journal(journal)
        print(f"MARK_OK journal emptied {removed} lines")
        return
    if args.renumber:
        if not os.path.isfile(plan):
            fail(f"no plan at {plan}")
        text, bom, newline = read_text(plan)
        lines, ends_open = split_lines(text, newline)
        moves = renumber(lines)
        write_text(plan, join_lines(lines, newline, ends_open), bom)
        print("MARK_OK renumbered " + (" ".join(moves) or "nothing"))
        return
    if not args.task_id or not args.mark:
        fail("give a task id and a mark: " + ", ".join(list(MARKS) + ["add"]))
    if not re.fullmatch(r"T\d+\.\d+", args.task_id):
        fail(f"{args.task_id} is not a task id like T1.2")
    if not os.path.isfile(plan):
        fail(f"no plan at {plan}")

    text, bom, newline = read_text(plan)
    lines, ends_open = split_lines(text, newline)
    hits = [index for index, line in enumerate(lines) if (found := TASK.match(line)) and found.group(3) == args.task_id]
    if args.mark == "add":
        if hits:
            fail(f"{args.task_id} is in the plan already")
        if not args.text or not args.text.strip():
            fail("add needs the task text")
        index = insert_at(lines, args.task_id, args.after)
        lines.insert(index, f"- [ ] {args.task_id} {args.text.strip()}")
        write_text(plan, join_lines(lines, newline, ends_open), bom)
        add_journal(journal, journal_line(args.task_id, "add", " ", args.note, args.text), newline)
        print(f"MARK_OK {args.task_id} add")
        return
    if not hits:
        fail(f"{args.task_id} is not in the plan")
    if len(hits) > 1:
        fail(f"{args.task_id} is in the plan {len(hits)} times")

    mark = MARKS[args.mark]
    index = hits[0]
    lines[index] = marked(lines[index], mark, args.text, args.worker)
    write_text(plan, join_lines(lines, newline, ends_open), bom)

    task_text = LINK.sub("", TASK.match(lines[index]).group(4)).strip()
    add_journal(journal, journal_line(args.task_id, args.mark, mark, args.note, task_text), newline)
    print(f"MARK_OK {args.task_id} {args.mark}")


main()
