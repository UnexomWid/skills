import argparse
import ctypes
import json
import os
import re
import secrets
import shutil
import subprocess
import sys
import time
from datetime import datetime, timezone

POLL_SECONDS = 1
BEAT_SECONDS = 60
STATS_FILE = "stats_outside.jsonl"
DEFAULT_TIMEOUT = 900
CHECK_TIMEOUT = 300
CHECK_PROMPT = "Answer with the one word OK. Change no file. Run no command.\n"
NO_WINDOW = 0x08000000 if os.name == "nt" else 0
PROCESS_TERMINATE_AND_SET_QUOTA = 0x0101
BOX = re.compile(r"^\s*[-*+]\s+\[([ xX])\]")
NOW = re.compile(r"^\s*now\s*:\s*(.*)$", re.I | re.M)
TOKEN_KEYS = ("input", "output", "cacheRead", "cacheWrite")


class Refused(Exception):
    pass


def stamp(seconds):
    return datetime.fromtimestamp(seconds, timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z")


def read(path):
    with open(path, encoding="utf-8") as file:
        return file.read()


def write(path, text):
    with open(path, "w", encoding="utf-8", newline="\n") as file:
        file.write(text)


def forward(path):
    return os.path.abspath(path).replace("\\", "/")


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


def providers_dir(root):
    return os.path.join(root, ".ok", "providers")


def load(root, name):
    path = os.path.join(providers_dir(root), f"{name}.json")
    if not os.path.isfile(path):
        raise Refused(f"no provider {name}: {forward(path)} does not exist")
    try:
        provider = json.loads(read(path))
    except ValueError as error:
        raise Refused(f"{name}.json is not valid JSON: {error}")
    problems = shape_problems(provider)
    if problems:
        raise Refused(f"{name}.json: {'; '.join(problems)}")
    provider["name"] = name
    provider["folder"] = os.path.dirname(path)
    return provider


def shape_problems(provider):
    problems = []
    if not isinstance(provider, dict):
        return ["the file must hold a JSON object"]
    models = provider.get("models")
    if not isinstance(models, dict) or not models:
        problems.append("`models` must map each model name to a list of efforts")
    else:
        for model, efforts in models.items():
            if not isinstance(efforts, list) or not efforts or not all(isinstance(effort, str) and effort for effort in efforts):
                problems.append(f"model {model} needs a list of efforts")
    if not isinstance(provider.get("about"), str) or not provider["about"].strip():
        problems.append("`about` must say what the provider can do")
    for key in ("script", "host"):
        if key in provider and (not isinstance(provider[key], str) or not provider[key]):
            problems.append(f"`{key}` must be a name")
    if "script" not in provider and "host" not in provider:
        problems.append("a provider needs a `script`, a `host` or both")
    return problems


def script_of(provider):
    path = os.path.join(provider["folder"], provider["script"])
    if not os.path.isfile(path):
        raise Refused(f"provider {provider['name']}: script {forward(path)} does not exist")
    return os.path.abspath(path)


def git_bash():
    for folder in os.environ.get("PATH", "").split(os.pathsep):
        found = shutil.which("bash", path=folder)
        if found and "system32" not in found.lower():
            return found
    for found in (r"C:\Program Files\Git\bin\bash.exe", r"C:\Program Files\Git\usr\bin\bash.exe"):
        if os.path.isfile(found):
            return found
    raise Refused("no Git Bash found for a .sh script")


def command_of(script):
    if script.endswith(".sh"):
        return [git_bash(), script]
    if script.endswith(".py"):
        return [sys.executable, "-I", script]
    return [script]


def check_choice(provider, model, effort):
    if "script" not in provider:
        raise Refused(f"{provider['name']} has no script: a {provider['host']} main session starts {model} with its own worker tool")
    efforts = provider["models"].get(model)
    if efforts is None:
        raise Refused(f"provider {provider['name']} has no model {model}. Models: {', '.join(provider['models'])}")
    if effort not in efforts:
        raise Refused(f"model {model} has no effort {effort}. Efforts: {', '.join(efforts)}")


def job_of(process):
    if os.name != "nt":
        return None
    kernel = ctypes.WinDLL("kernel32")
    kernel.CreateJobObjectW.restype = ctypes.c_void_p
    kernel.OpenProcess.restype = ctypes.c_void_p
    job = kernel.CreateJobObjectW(None, None)
    handle = kernel.OpenProcess(PROCESS_TERMINATE_AND_SET_QUOTA, False, process.pid)
    if job and handle:
        kernel.AssignProcessToJobObject(ctypes.c_void_p(job), ctypes.c_void_p(handle))
    if handle:
        kernel.CloseHandle(ctypes.c_void_p(handle))
    return job


def kill_tree(process, job):
    if os.name != "nt":
        process.kill()
        return
    # taskkill /T alone left the codex node process running after a timeout. The job holds every descendant.
    if job:
        ctypes.WinDLL("kernel32").TerminateJobObject(ctypes.c_void_p(job), 1)
    subprocess.run(["taskkill", "/T", "/F", "/PID", str(process.pid)], capture_output=True, creationflags=NO_WINDOW)


def call(root, provider, model, effort, prompt_file, out_dir, timeout, on_beat=None):
    os.makedirs(out_dir, exist_ok=True)
    command = command_of(script_of(provider)) + [model, effort, forward(prompt_file), forward(out_dir)]
    environment = dict(os.environ, OK_PYTHON=sys.executable)
    start = time.time()
    next_beat = start + BEAT_SECONDS
    with open(os.path.join(out_dir, "log.txt"), "wb") as log:
        process = subprocess.Popen(command, cwd=root, env=environment, stdin=subprocess.DEVNULL, stdout=log,
                                   stderr=subprocess.STDOUT, creationflags=NO_WINDOW)
        job = job_of(process)
        while process.poll() is None:
            time.sleep(POLL_SECONDS)
            if time.time() - start > timeout:
                kill_tree(process, job)
                process.wait()
                return None
            if on_beat and time.time() >= next_beat:
                on_beat(int((time.time() - start) // 60))
                next_beat += BEAT_SECONDS
    return process.returncode


def answer_in(out_dir):
    path = os.path.join(out_dir, "answer.md")
    return path if os.path.isfile(path) and read(path).strip() else ""


def tokens_in(out_dir):
    path = os.path.join(out_dir, "tokens.json")
    try:
        found = json.loads(read(path))
    except (OSError, ValueError):
        return None
    tokens = {key: int(found.get(key, 0)) for key in TOKEN_KEYS}
    return tokens if any(tokens.values()) else None


def slug(title):
    words = re.sub(r"[^a-z0-9]+", "-", title.lower()).strip("-")[:40].rstrip("-")
    return words or "agent"


def free_card(root, title):
    folder = os.path.join(root, ".ok", "progress")
    os.makedirs(folder, exist_ok=True)
    while True:
        agent = "ext" + secrets.token_hex(5)
        path = os.path.join(folder, f"{slug(title)}-{agent[-6:]}.md")
        if not os.path.exists(path):
            return agent, path


def now_of(text):
    found = NOW.search(text)
    return found.group(1).strip() if found else ""


def with_now(text, now):
    if NOW.search(text):
        return NOW.sub(lambda _: f"Now: {now}", text, count=1)
    lines = text.split("\n")
    lines.insert(1, f"Now: {now}")
    return "\n".join(lines)


def beat(card):
    def on_beat(minutes):
        text = read(card)
        if now_of(text).lower().startswith("thinking"):
            write(card, with_now(text, f"Thinking, {minutes} min"))
    return on_beat


def progress_block(card):
    return "\n".join([
        "",
        "<progress-file>",
        f"The user watches your progress in {forward(card)}. Its head is written. It is the one file you may always edit, also when the task says to change no file. Read it, then keep it true with small edits:",
        "- Add 3 to 12 steps from your task as `- [ ] 1. <step>`. Change the list when the plan changes.",
        "- Each time a step ends, tick it `[x]` and set `Now:` for the next step, before you start that step.",
        "- `Now: <what you do>`: at most 5 words, 32 characters.",
        "- At the end, before your final answer: `Now: Done` or `Now: Blocked: <reason>`.",
        "- Do not change the title, the Icon, the Model or the Agent line.",
        "</progress-file>",
        "",
    ])


def append_stats(root, line):
    path = os.path.join(root, ".ok", STATS_FILE)
    head = ""
    if os.path.isfile(path) and os.path.getsize(path) > 0:
        with open(path, "rb") as file:
            file.seek(-1, os.SEEK_END)
            head = "" if file.read(1) == b"\n" else "\n"
    with open(path, "a", encoding="utf-8", newline="\n") as file:
        file.write(head + json.dumps(line, ensure_ascii=False, separators=(",", ":")) + "\n")


def stats_line(card, agent, provider, model, effort, began, ended, reason, tokens):
    text = read(card)
    boxes = [found.group(1) for found in map(BOX.match, text.splitlines()) if found]
    now = now_of(text)
    line = {
        "title": next((one[2:].strip() for one in text.splitlines() if one.startswith("# ")), ""),
        "agent": agent,
        "provider": provider,
        "model": model,
        "effort": effort,
        "start": stamp(began),
        "end": stamp(ended),
        "wallSeconds": round(ended - began),
        "stepsDone": sum(1 for box in boxes if box != " "),
        "stepsTotal": len(boxes),
        "state": "blocked" if re.match(r"blocked\b", now, re.I) else "done" if re.match(r"done\b", now, re.I) else "working",
        "now": now,
        "reason": reason,
        "resumes": 0,
        "modelId": model,
    }
    if tokens:
        line["tokens"] = tokens
    return line


def note_run(root, provider, model, effort, title, failed):
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
    try:
        import notes
    except ImportError:
        return "NOTES_MISSING no notes.py next to run_provider.py: /ok-rules copies it"
    try:
        return notes.record_run(root, provider, model, effort, title, failed)
    except notes.Refused as error:
        return f"NOTES_FAILED {error}"


def shown(root, path):
    try:
        return os.path.relpath(path, root).replace("\\", "/")
    except ValueError:
        return forward(path)


def run(args):
    root = find_root(args.root)
    title = " ".join(args.title.split())
    if not title:
        raise Refused("empty title")
    if args.timeout <= 0:
        raise Refused("timeout must be above 0")
    if not os.path.isfile(args.prompt_file):
        raise Refused(f"no prompt file {args.prompt_file}")
    provider = load(root, args.provider)
    check_choice(provider, args.model, args.effort)
    script_of(provider)

    agent, card = free_card(root, title)
    name = os.path.basename(card)[:-3]
    head = [f"# {title}", f"Icon: {args.icon or provider.get('icon') or '🛰️'}", f"Model: {args.model} · {args.effort}", f"Agent: {agent}"]
    head += [f"Parent: {args.parent}"] if args.parent else []
    write(card, "\n".join(head + ["Now: Thinking", ""]))

    out_dir = os.path.join(root, ".ok", "scratch", "ext", name)
    os.makedirs(out_dir, exist_ok=True)
    prompt_file = os.path.join(out_dir, "prompt.md")
    write(prompt_file, read(args.prompt_file).rstrip("\n") + "\n" + progress_block(card))

    began = time.time()
    code = call(root, provider, args.model, args.effort, prompt_file, out_dir, args.timeout, beat(card))
    ended = time.time()
    answer = answer_in(out_dir) if code == 0 else ""
    reason = "answer" if answer else "aborted" if code is None else "error"

    text = read(card)
    if not re.match(r"(done|blocked)\b", now_of(text), re.I) or reason != "answer":
        write(card, with_now(text, {"answer": "Done", "aborted": "Blocked: timeout", "error": "Blocked: failed"}[reason]))
    append_stats(root, stats_line(card, agent, args.provider, args.model, args.effort, began, ended, reason, tokens_in(out_dir)))
    print(note_run(root, args.provider, args.model, args.effort, title, reason != "answer"))

    if answer:
        return f"EXT_OK {shown(root, answer)}"
    why = f"timeout after {args.timeout}s" if code is None else f"exit {code}" if code else "no answer"
    raise Refused(f"{why}, log {shown(root, os.path.join(out_dir, 'log.txt'))}")


def check(args):
    root = find_root(args.root)
    folder = providers_dir(root)
    names = sorted(entry[:-5] for entry in os.listdir(folder) if entry.endswith(".json")) if os.path.isdir(folder) else []
    if not names:
        raise Refused(f"no provider in {forward(folder)}")
    out_root = os.path.join(root, ".ok", "scratch", "ext", "check")
    os.makedirs(out_root, exist_ok=True)
    prompt_file = os.path.join(out_root, "prompt.md")
    write(prompt_file, CHECK_PROMPT)
    failed = []
    for name in names:
        try:
            provider = load(root, name)
            if "script" not in provider:
                print(f"CHECK_NO_SCRIPT {name}: {', '.join(provider['models'])} start only in a {provider['host']} main session")
                continue
            model = next(iter(provider["models"]))
            effort = provider["models"][model][0]
            began = time.time()
            code = call(root, provider, model, effort, prompt_file, os.path.join(out_root, name), args.timeout)
            answer = answer_in(os.path.join(out_root, name)) if code == 0 else ""
            if not answer:
                raise Refused(f"timeout after {args.timeout}s" if code is None else f"exit {code}, no answer")
            tokens = tokens_in(os.path.join(out_root, name))
            print(f"CHECK_OK {name} {model} {effort} {round(time.time() - began)}s tokens={'none' if tokens is None else sum(tokens.values())}")
        except Refused as error:
            failed.append(name)
            print(f"CHECK_FAILED {name}: {error}")
    if failed:
        raise Refused(f"check failed for {', '.join(failed)}")
    return f"EXT_OK check passed for {len(names)} providers"


def main():
    parser = argparse.ArgumentParser(description="Run a worker on an outside model through its provider script, with a card, a stats line and a time limit.")
    parser.add_argument("--root", help="the project folder that holds .ok, default the nearest one above the current folder")
    modes = parser.add_subparsers(dest="mode", required=True)
    one = modes.add_parser("run", help="run 1 prompt file on 1 provider")
    one.add_argument("provider", help="the name of .ok/providers/<name>.json")
    one.add_argument("model")
    one.add_argument("effort")
    one.add_argument("prompt_file")
    one.add_argument("--title", required=True, help="card title, like 'T4.2 Review the parser'")
    one.add_argument("--timeout", type=int, default=DEFAULT_TIMEOUT, help=f"seconds, default {DEFAULT_TIMEOUT}")
    one.add_argument("--icon", help="card icon, default the provider's icon")
    one.add_argument("--parent", help="the Agent line of the card of the worker that asked for this run")
    every = modes.add_parser("check", help="ask each scripted provider for 1 short answer")
    every.add_argument("--timeout", type=int, default=CHECK_TIMEOUT, help=f"seconds per provider, default {CHECK_TIMEOUT}")
    args = parser.parse_args()
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")
    try:
        print(run(args) if args.mode == "run" else check(args))
    except Refused as error:
        print(f"EXT_FAILED {error}")
        sys.exit(2)


main()
