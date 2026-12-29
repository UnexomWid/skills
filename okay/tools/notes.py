import argparse
import json
import os
import re
import sys
import time
from datetime import datetime, timezone

READY_WORKERS = 5
STATS_FILES = ("stats.jsonl", "stats_outside.jsonl")
CHANGES = "changes"
OPEN = "Open"
WORTHS = {"yes": "Yes", "partly": "Partly", "no": "No", "cannot": "Cannot be measured"}
KINDS = ("yes", "partly", "no", "cannot", "open")
TIME_FORM = "%Y-%m-%d %H:%M"
LOCK_WAIT = 10
LOCK_STALE = 30
NAME = re.compile(r"^[a-z0-9][a-z0-9_-]*$")
RUNS = re.compile(r"^(\d+)(?:, (\d+) failed)?$")
CHANGE_COLUMNS = ["#", "When", "Saw", "Changed", "Worth"]
RUN_COLUMNS = ["#", "When", "Runs", "Model and effort", "Asked for", "What was used", "Worth"]


class Refused(Exception):
    pass


def find_root(given):
    if given:
        return os.path.abspath(given)
    folder = os.getcwd()
    while not os.path.isdir(os.path.join(folder, ".ok")):
        parent = os.path.dirname(folder)
        if parent == folder:
            raise Refused("no .ok folder here or above. Run from the project or give --root")
        folder = parent
    return folder


def kind_of(name):
    name = CHANGES if name in ("change", CHANGES) else name
    if not NAME.match(name):
        raise Refused(f"bad name {name!r}: use change or a provider name like codex")
    return name


def path_of(root, kind):
    return os.path.join(root, ".ok", f"notes_{kind}.md")


def head_of(kind):
    if kind == CHANGES:
        return [
            "# Notes: did my own changes to the way of work pay off?",
            "",
            "",
            "",
            "Each change that I made to the way of work on my own: a rule, a tool, a brief, the size of a task. A thing that you asked for is not here. \"Worth\" says if the change brought a real gain. It stays open until enough workers have used the change.",
            "",
        ], CHANGE_COLUMNS
    return [
        f"# Notes: did the outside model {kind} pay off?",
        "",
        "",
        "",
        "One row per outside run. Runs with the same title share 1 row. The runner writes the row when a run ends. \"Worth\" says what the answer brought. It stays open until enough work has used the answer.",
        "",
    ], RUN_COLUMNS


def cell(text):
    return " ".join(str(text).replace("|", "/").split()) or "-"


def row_line(cells):
    return "| " + " | ".join(cell(one) for one in cells) + " |"


class Notes:
    def __init__(self, root, kind):
        self.kind = kind
        self.path = path_of(root, kind)
        if os.path.isfile(self.path):
            with open(self.path, encoding="utf-8") as file:
                self.lines = file.read().splitlines()
        else:
            head, columns = head_of(kind)
            self.lines = head + [row_line(columns), "| " + " | ".join(":---" for _ in columns) + " |"]
        self.header = next((index for index, line in enumerate(self.lines) if line.startswith("| # |")), None)
        if self.header is None:
            raise Refused(f"{os.path.basename(self.path)} has no table that starts with `| # |`")
        self.columns = [one.strip() for one in self.lines[self.header].strip().strip("|").split("|")]

    def rows(self):
        found = []
        for index in range(self.header + 2, len(self.lines)):
            line = self.lines[index]
            if not line.startswith("|"):
                continue
            cells = [one.strip() for one in line.strip().strip("|").split("|")]
            if cells and cells[0].isdigit() and len(cells) == len(self.columns):
                found.append((index, dict(zip(self.columns, cells))))
        return found

    def add(self, values):
        number = max((int(row["#"]) for _, row in self.rows()), default=0) + 1
        values = dict(values, **{"#": str(number)})
        last = max((index for index, _ in self.rows()), default=self.header + 1)
        self.lines.insert(last + 1, row_line([values.get(column, "-") for column in self.columns]))
        return number

    def put(self, index, row):
        self.lines[index] = row_line([row[column] for column in self.columns])

    def find(self, number):
        for index, row in self.rows():
            if row["#"] == str(number):
                return index, row
        raise Refused(f"{os.path.basename(self.path)} has no row #{number}")

    def counts(self):
        tally = {kind: 0 for kind in KINDS}
        for _, row in self.rows():
            tally[worth_kind(row["Worth"])] += 1
        total = sum(tally.values())
        return (f"So far: {total} row{'' if total == 1 else 's'}. Yes {tally['yes']}, partly {tally['partly']}, no {tally['no']}, "
                f"cannot be measured {tally['cannot']}, open {tally['open']}.")

    def save(self):
        place = next((index for index, line in enumerate(self.lines) if line.startswith("So far:")), None)
        if place is None:
            while len(self.lines) < 3:
                self.lines.insert(1, "")
            if self.lines[2]:
                self.lines.insert(2, "")
            place = 2
        self.lines[place] = self.counts()
        with open(self.path, "w", encoding="utf-8", newline="\n") as file:
            file.write("\n".join(self.lines).rstrip("\n") + "\n")


def worth_kind(text):
    low = text.lower()
    for kind, word in WORTHS.items():
        if re.match(rf"{re.escape(word.lower())}\b", low):
            return kind
    return "open"


class locked:
    def __init__(self, root):
        self.path = os.path.join(root, ".ok", "scratch", "notes.lock")

    def __enter__(self):
        os.makedirs(os.path.dirname(self.path), exist_ok=True)
        deadline = time.time() + LOCK_WAIT
        while True:
            try:
                os.close(os.open(self.path, os.O_CREAT | os.O_EXCL | os.O_WRONLY))
                return self
            except FileExistsError:
                try:
                    if time.time() - os.path.getmtime(self.path) > LOCK_STALE:
                        os.remove(self.path)
                        continue
                except OSError:
                    continue
                if time.time() > deadline:
                    raise Refused("the notes are busy: another run writes them")
                time.sleep(0.1)

    def __exit__(self, *_):
        try:
            os.remove(self.path)
        except OSError:
            pass


def now_text():
    return datetime.now().strftime(TIME_FORM)


def add_change(root, saw, changed, when=None):
    with locked(root):
        notes = Notes(root, CHANGES)
        number = notes.add({"When": when or now_text(), "Saw": saw, "Changed": changed, "Worth": OPEN})
        notes.save()
    return f"changes #{number} open"


def record_run(root, provider, model, effort, title, failed=False):
    kind = kind_of(provider)
    choice = f"{model} {effort}"
    with locked(root):
        notes = Notes(root, kind)
        for index, row in notes.rows():
            if row["Asked for"] == cell(title) and worth_kind(row["Worth"]) == "open":
                runs = RUNS.match(row["Runs"])
                count, fails = (int(runs.group(1)), int(runs.group(2) or 0)) if runs else (1, 0)
                count, fails = count + 1, fails + (1 if failed else 0)
                row["Runs"] = f"{count}, {fails} failed" if fails else str(count)
                if choice not in [one.strip() for one in row["Model and effort"].split(",")]:
                    row["Model and effort"] += f", {choice}"
                notes.put(index, row)
                notes.save()
                return f"NOTE {kind} #{row['#']} open, {count} runs"
        number = notes.add({"When": now_text(), "Runs": "1, 1 failed" if failed else "1", "Model and effort": choice,
                            "Asked for": title, "What was used": "-", "Worth": OPEN})
        notes.save()
    return f"NOTE {kind} #{number} open"


def set_worth(root, kind, number, worth, brought, used=None):
    kind = kind_of(kind)
    if worth not in WORTHS:
        raise Refused(f"worth must be one of {', '.join(WORTHS)}")
    if not brought.strip():
        raise Refused("say in a few words what it brought")
    with locked(root):
        notes = Notes(root, kind)
        if not os.path.isfile(notes.path):
            raise Refused(f"no file {os.path.basename(notes.path)}")
        index, row = notes.find(number)
        row["Worth"] = f"{WORTHS[worth]}: {brought}"
        if used is not None:
            if "What was used" not in row:
                raise Refused("--used is only for a provider row")
            row["What was used"] = used
        notes.put(index, row)
        notes.save()
    return f"{kind} #{number} {WORTHS[worth].lower()}"


def parse_end(text):
    try:
        return datetime.fromisoformat(str(text).replace("Z", "+00:00"))
    except ValueError:
        return None


def stats_ends(root):
    ends = []
    for name in STATS_FILES:
        path = os.path.join(root, ".ok", name)
        if not os.path.isfile(path):
            continue
        with open(path, encoding="utf-8") as file:
            for line in file:
                try:
                    found = json.loads(line)
                except ValueError:
                    continue
                end = parse_end(found.get("end", "")) if isinstance(found, dict) else None
                if end and end.tzinfo:
                    ends.append((end, cell(found.get("title", ""))))
    return ends


def age_text(seconds):
    hours = seconds / 3600
    return f"{int(hours)}h" if hours < 48 else f"{int(hours // 24)}d"


def note_files(root):
    folder = os.path.join(root, ".ok")
    kinds = [entry[6:-3] for entry in os.listdir(folder) if re.fullmatch(r"notes_[a-z0-9][a-z0-9_-]*\.md", entry)]
    return sorted(kinds, key=lambda kind: (kind != CHANGES, kind))


def open_rows(root):
    ends = stats_ends(root)
    found = []
    for kind in note_files(root):
        try:
            notes = Notes(root, kind)
        except Refused:
            print(f"notes_{kind}.md: old form with no # column, skipped")
            continue
        for _, row in notes.rows():
            if worth_kind(row["Worth"]) != "open":
                continue
            try:
                when = datetime.strptime(row["When"], TIME_FORM).astimezone()
            except ValueError:
                found.append((kind, row, "?", None))
                continue
            own = row.get("Asked for")
            since = sum(1 for end, title in ends if end > when and title != own)
            found.append((kind, row, age_text((datetime.now(timezone.utc) - when).total_seconds()), since))
    return found


def show_open(root):
    found = open_rows(root)
    ready = 0
    for kind, row, age, since in found:
        is_ready = since is not None and since >= READY_WORKERS
        ready += is_ready
        what = row.get("Changed") or row.get("Asked for") or ""
        workers = "? workers" if since is None else f"{since} workers"
        print(f"{kind} #{row['#']} {age} {workers}{' ready' if is_ready else ''}: {what[:70]}")
    return f"NOTES_OK {len(found)} open, {ready} ready"


def init(root):
    made = []
    kinds = [CHANGES]
    folder = os.path.join(root, ".ok", "providers")
    if os.path.isdir(folder):
        for entry in sorted(os.listdir(folder)):
            if not entry.endswith(".json"):
                continue
            try:
                with open(os.path.join(folder, entry), encoding="utf-8") as file:
                    provider = json.load(file)
            except (OSError, ValueError):
                continue
            if isinstance(provider, dict) and "script" in provider and NAME.match(entry[:-5]):
                kinds.append(entry[:-5])
    with locked(root):
        for kind in kinds:
            if not os.path.isfile(path_of(root, kind)):
                Notes(root, kind).save()
                made.append(f"notes_{kind}.md")
    print("made " + ", ".join(made) if made else "all note files exist")
    return "NOTES_OK"


def main():
    parser = argparse.ArgumentParser(description="Keep the notes on what paid off: .ok/notes_changes.md and 1 .ok/notes_<provider>.md per outside provider.")
    parser.add_argument("--root", help="the project folder that holds .ok, default the nearest one above the current folder")
    modes = parser.add_subparsers(dest="mode", required=True)
    modes.add_parser("init", help="make each missing note file")
    add = modes.add_parser("add", help="add a row: change, or a provider name for an outside run")
    add.add_argument("kind", help="change, or a provider name like codex")
    add.add_argument("--saw", help="change: what you saw")
    add.add_argument("--changed", help="change: what you changed")
    add.add_argument("--when", help="change: the time, default now")
    add.add_argument("--model", help="provider: the model")
    add.add_argument("--effort", help="provider: the effort")
    add.add_argument("--asked", help="provider: the title of the run")
    add.add_argument("--failed", action="store_true", help="provider: the run gave no answer")
    modes.add_parser("open", help=f"list the open rows, with their age and the workers that ended since. A row with {READY_WORKERS} or more is ready")
    put = modes.add_parser("set", help="set the worth of a row")
    put.add_argument("kind", help="change, or a provider name")
    put.add_argument("number", type=int)
    put.add_argument("worth", help=", ".join(WORTHS))
    put.add_argument("brought", help="a few words on what it brought")
    put.add_argument("--used", help="provider: what was used of the answer")
    args = parser.parse_args()
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")
    try:
        root = find_root(args.root)
        if args.mode == "init":
            print(init(root))
        elif args.mode == "open":
            print(show_open(root))
        elif args.mode == "set":
            print(set_worth(root, args.kind, args.number, args.worth, args.brought, args.used))
            print("NOTES_OK")
        elif kind_of(args.kind) == CHANGES:
            if not (args.saw and args.changed):
                raise Refused("a change needs --saw and --changed")
            print(add_change(root, args.saw, args.changed, args.when))
            print("NOTES_OK")
        else:
            if not (args.model and args.effort and args.asked):
                raise Refused("a provider row needs --model, --effort and --asked")
            print(record_run(root, args.kind, args.model, args.effort, args.asked, args.failed))
            print("NOTES_OK")
    except Refused as error:
        print(f"NOTES_FAILED {error}")
        sys.exit(2)


if __name__ == "__main__":
    main()
