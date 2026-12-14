import argparse
import glob
import json
import os
import re
import shlex
import sys
from collections import Counter, defaultdict
from datetime import datetime

PROJECTS = os.path.expanduser("~/.claude/projects")
STATS_FILES = ("stats.jsonl", "stats_outside.jsonl")
SCRIPT_RUNNERS = {"python", "python3", "py", "node", "bash", "sh", "pwsh", "powershell", "ruby", "perl", "deno", "bun"}
SUBCOMMAND_RUNNERS = {"git", "npm", "pnpm", "yarn", "npx", "cargo", "dotnet", "go", "make", "docker", "gh", "uv", "pip", "claude", "mvn", "gradle"}
SHELL_TOOLS = {"Bash", "PowerShell"}
OPERATORS = {"|", "||", "&&", ";", "&", ";;", "|&"}
WRAPPERS = {"timeout", "time", "nice", "env", "exec", "command", "do", "then", "else", "!"}
SKIPPED = {"cd", "pushd", "popd", "export", "set", "source", ".", "true", ":", "for", "while", "if", "case", "done", "fi", "esac", "local"}
SCRIPT = re.compile(r"\.(py|sh|ps1|js|mjs|cjs|ts|rb|pl|bat|cmd)$", re.IGNORECASE)
FAILED_MARK = re.compile(r"\bFAIL(?:ED)?\b")
ERROR_LINE = re.compile(r"\bFAIL(?:ED)?\b|Error\b|error:|not found|No such file")
UTILITIES = {"sed", "grep", "rg", "cat", "echo", "printf", "ls", "head", "tail", "wc", "sort", "uniq", "cut", "tr", "awk", "find", "xargs", "tee", "mkdir", "touch", "sleep"}
TIME_SINKS = re.compile(r"Time sinks:\s*(.+)")
TOP = 8


def parse_time(stamp):
    return datetime.fromisoformat(stamp.replace("Z", "+00:00"))


def project_root(given):
    if given:
        return os.path.abspath(given)
    here = os.getcwd()
    while True:
        if os.path.isdir(os.path.join(here, ".ok")):
            return here
        parent = os.path.dirname(here)
        if parent == here:
            return os.getcwd()
        here = parent


def transcript_folder(root):
    slug = re.sub(r"[^A-Za-z0-9]", "-", root).lower()
    for folder in glob.glob(os.path.join(PROJECTS, "*")):
        if os.path.basename(folder).lower() == slug:
            return folder
    return None


def tokens_of(text):
    lexer = shlex.shlex(text, posix=True, punctuation_chars=True)
    lexer.whitespace_split = True
    try:
        return list(lexer)
    except ValueError:
        return text.split()


def segments_of(command):
    segments = [[]]
    for token in tokens_of(command.split("<<")[0]):
        if token in OPERATORS:
            segments.append([])
        else:
            segments[-1].append(token)
    return [words_of(segment) for segment in segments]


def words_of(words):
    words = [word for word in words if word.strip("(){}") != ""]
    while words and (re.fullmatch(r"[A-Za-z_][A-Za-z0-9_]*=.*", words[0]) or words[0] in WRAPPERS):
        words = words[2:] if words[0] == "timeout" else words[1:]
    return words


def segment_label(words):
    program = os.path.basename(words[0]).lower().removesuffix(".exe")
    if program in SCRIPT_RUNNERS:
        if {"-", "-c", "-e", "-Command"} & set(words):
            return f"{program} inline"
        script = next((word for word in words[1:] if SCRIPT.search(word)), "")
        return f"{program} {os.path.basename(script)}".rstrip()
    rest = [word for word in words[1:] if not word.startswith("-")]
    if program in SUBCOMMAND_RUNNERS and rest:
        return f"{program} {rest[0]}"
    return program


def shell_label(tool, command):
    segments = [words for words in segments_of(command) if words and words[0] not in SKIPPED]
    if not segments:
        return tool
    main = next((words for words in segments if os.path.basename(words[0]).lower() not in UTILITIES), segments[0])
    return f"{tool} {segment_label(main)}"


def label_of(name, tool_input):
    if name in SHELL_TOOLS:
        return shell_label(name, tool_input.get("command", ""))
    return name


def result_text(block):
    content = block.get("content")
    if isinstance(content, str):
        return content
    if isinstance(content, list):
        return " ".join(part.get("text", "") for part in content if isinstance(part, dict))
    return ""


def failure_of(label, block):
    lines = [line.strip() for line in result_text(block).splitlines() if line.strip()]
    is_shell = label.split(" ")[0] in SHELL_TOOLS
    if not block.get("is_error") and not (is_shell and any(FAILED_MARK.search(line) for line in lines[-2:])):
        return None
    marked = [line for line in lines if ERROR_LINE.search(line)]
    line = (marked or lines or [""])[-1]
    line = re.sub(r"<[^>]+>", "", line)
    line = re.sub(r"\d+(\.\d+)?", "N", line)
    return line[:90]


def time_sinks_in(text):
    found = TIME_SINKS.findall(text or "")
    return found[-1].strip() if found else ""


def title_of(path):
    meta = path.removesuffix(".jsonl") + ".meta.json"
    try:
        with open(meta, encoding="utf-8") as file:
            return json.load(file).get("description", "")
    except (OSError, ValueError):
        return ""


def analyse(path):
    first = last = None
    pending = {}
    wait = defaultdict(float)
    calls = defaultdict(int)
    slowest = []
    edits = defaultdict(int)
    chars = defaultdict(int)
    tokens_out = 0
    context_peak = 0
    failed = Counter()
    model = ""
    sinks = ""
    with open(path, encoding="utf-8") as lines:
        for line in lines:
            try:
                entry = json.loads(line)
            except ValueError:
                continue
            stamp = entry.get("timestamp")
            message = entry.get("message")
            if not stamp or not isinstance(message, dict):
                continue
            now = parse_time(stamp)
            first = first or now
            last = now
            usage = message.get("usage") or {}
            tokens_out += usage.get("output_tokens", 0)
            context = usage.get("input_tokens", 0) + usage.get("cache_read_input_tokens", 0) + usage.get("cache_creation_input_tokens", 0)
            context_peak = max(context_peak, context)
            model = message.get("model") or model
            content = message.get("content")
            if not isinstance(content, list):
                continue
            for block in content:
                kind = block.get("type")
                if kind == "thinking":
                    chars["thinking"] += len(block.get("thinking", ""))
                elif kind == "text":
                    chars["text"] += len(block.get("text", ""))
                    sinks = time_sinks_in(block.get("text")) or sinks
                elif kind == "tool_use":
                    tool_input = block.get("input") or {}
                    label = label_of(block.get("name", "?"), tool_input)
                    pending[block.get("id")] = (now, label)
                    calls[label] += 1
                    sinks = time_sinks_in(str(tool_input.get("message", ""))) or sinks
                    if block.get("name") in ("Edit", "Write"):
                        edits[os.path.basename(tool_input.get("file_path", "?"))] += 1
                        chars["code"] += len(tool_input.get("new_string", "")) + len(tool_input.get("content", ""))
                elif kind == "tool_result" and block.get("tool_use_id") in pending:
                    started, label = pending.pop(block["tool_use_id"])
                    seconds = (now - started).total_seconds()
                    wait[label] += seconds
                    slowest.append((seconds, label))
                    failure = failure_of(label, block)
                    if failure is not None:
                        failed[(label, failure)] += 1
    if not first:
        return None
    wall = (last - first).total_seconds()
    return {
        "name": os.path.basename(path).removeprefix("agent-").removesuffix(".jsonl"),
        "title": title_of(path), "wall": wall, "tool_wait": sum(wait.values()), "wait": wait, "calls": calls,
        "slowest": sorted(slowest, reverse=True)[:3], "edits": edits, "chars": chars, "tokens_out": tokens_out,
        "context_peak": context_peak, "failed": failed, "model": model, "sinks": sinks,
    }


def show(stats):
    wall = stats["wall"]
    waited = stats["tool_wait"]
    share = 100 * waited / wall if wall else 0
    title = f" \"{stats['title']}\"" if stats["title"] else ""
    print(f"{stats['name']}{title} {stats['model']} wall={wall:.0f}s tools={waited:.0f}s ({share:.0f}%) model={wall - waited:.0f}s "
          f"out_tokens={stats['tokens_out']} context_peak={stats['context_peak']}")
    chars = stats["chars"]
    print(f"  wrote chars: thinking={chars['thinking']} text={chars['text']} code={chars['code']}")
    by_wait = sorted(stats["wait"].items(), key=lambda item: -item[1])[:6]
    print("  tool time: " + ", ".join(f"{label} {seconds:.0f}s x{stats['calls'][label]}" for label, seconds in by_wait))
    failed = Counter()
    for (label, _), count in stats["failed"].items():
        failed[label] += count
    if failed:
        print("  failed results: " + ", ".join(f"{label} x{count}" for label, count in failed.most_common()))
    rework = [f"{name} x{count}" for name, count in sorted(stats["edits"].items(), key=lambda item: -item[1]) if count >= 3][:5]
    if rework:
        print("  files edited 3+ times: " + ", ".join(rework))
    print("  slowest calls: " + ", ".join(f"{label} {seconds:.0f}s" for seconds, label in stats["slowest"]))


def stats_lines(root):
    lines = []
    for name in STATS_FILES:
        path = os.path.join(root, ".ok", name)
        if not os.path.isfile(path):
            continue
        with open(path, encoding="utf-8") as file:
            for line in file:
                try:
                    lines.append(json.loads(line))
                except ValueError:
                    continue
    return lines


def show_totals(all_stats, root):
    wall = sum(stats["wall"] for stats in all_stats)
    waited = sum(stats["tool_wait"] for stats in all_stats)
    tokens = sum(stats["tokens_out"] for stats in all_stats)
    print(f"totals: {len(all_stats)} workers wall={wall:.0f}s tools={waited:.0f}s model={wall - waited:.0f}s out_tokens={tokens}")
    models = defaultdict(lambda: [0, 0.0])
    for stats in all_stats:
        models[stats["model"] or "?"][0] += 1
        models[stats["model"] or "?"][1] += stats["wall"]
    print("  by model: " + ", ".join(f"{model} x{count} {seconds:.0f}s" for model, (count, seconds) in sorted(models.items(), key=lambda item: -item[1][1])))
    wait = defaultdict(float)
    calls = defaultdict(int)
    for stats in all_stats:
        for label, seconds in stats["wait"].items():
            wait[label] += seconds
            calls[label] += stats["calls"][label]
    print("top tool time:")
    for label, seconds in sorted(wait.items(), key=lambda item: -item[1])[:TOP]:
        print(f"  {label} {seconds:.0f}s x{calls[label]} avg={seconds / calls[label]:.1f}s")
    failed = Counter()
    workers = defaultdict(set)
    for stats in all_stats:
        for key, count in stats["failed"].items():
            failed[key] += count
            workers[key].add(stats["name"])
    repeats = [(key, count) for key, count in failed.most_common() if count >= 2][:TOP]
    print("repeated failed results:" + ("" if repeats else " none"))
    for (label, text), count in repeats:
        print(f"  x{count} in {len(workers[(label, text)])} workers: {label}: {text}")
    sinks = [stats for stats in all_stats if stats["sinks"]]
    print("time sinks named by workers:" + ("" if sinks else " none found"))
    for stats in sinks:
        print(f"  {stats['title'] or stats['name']}: {stats['sinks']}")
    lines = stats_lines(root)
    if lines:
        states = Counter(line.get("state", "?") for line in lines)
        resumed = sum(1 for line in lines if line.get("resumes", 0) > 0)
        print(f"stats.jsonl: {len(lines)} lines, " + ", ".join(f"{state} {count}" for state, count in states.most_common()) + f", resumed runs {resumed}")
        counted = [line for line in lines if isinstance(line.get("toolCalls"), int)]
        if counted:
            calls = sum(line["toolCalls"] for line in counted)
            print(f"  tool calls: {calls} in {len(counted)} runs, avg={calls / len(counted):.0f}; most:")
            for line in sorted(counted, key=lambda one: -one["toolCalls"])[:TOP]:
                print(f"    {stats_line_text(line)}")


def stats_line_text(line):
    end = str(line.get("end", ""))[:16].replace("T", " ")
    parts = [line.get("title") or line.get("agent", "?"), f"end={end}"]
    if isinstance(line.get("toolCalls"), int):
        parts.append(f"tool_calls={line['toolCalls']}")
    tokens = line.get("tokens")
    if isinstance(tokens, dict):
        parts.append(f"tokens in={tokens.get('input', 0)} out={tokens.get('output', 0)} cache_read={tokens.get('cacheRead', 0)} cache_write={tokens.get('cacheWrite', 0)}")
    return " ".join(str(part) for part in parts)


def main():
    parser = argparse.ArgumentParser(description="Time, tokens and failures of the subagents of a Claude Code project.")
    parser.add_argument("agents", nargs="*", help="agent ids (or parts of them) or transcript paths; none means all subagents")
    parser.add_argument("--totals", action="store_true", help="print sums over all selected workers instead of one block each")
    parser.add_argument("--all", action="store_true", help="read every session of the project, not only the newest one")
    parser.add_argument("--project", help="project root; default: the nearest folder up from here that holds .ok")
    args = parser.parse_args()

    root = project_root(args.project)
    folder = transcript_folder(root)
    paths = sorted(glob.glob(os.path.join(folder, "*", "subagents", "agent-*.jsonl")), key=os.path.getmtime) if folder else []
    if args.agents:
        paths = [path for path in paths if any(key in path for key in args.agents)] + [key for key in args.agents if os.path.isfile(key)]
    elif not args.all and paths:
        newest_session = os.path.dirname(paths[-1])
        paths = [path for path in paths if os.path.dirname(path) == newest_session]
    if not paths:
        print(f"no transcripts found for {root}", file=sys.stderr)
        sys.exit(1)

    all_stats = [stats for stats in map(analyse, paths) if stats]
    if args.totals:
        show_totals(all_stats, root)
        return
    lines = stats_lines(root)
    for stats in all_stats:
        show(stats)
        for line in lines:
            if line.get("agent") and line.get("agent") == stats["name"] and ("toolCalls" in line or "tokens" in line):
                print(f"  stats line: {stats_line_text(line)}")


main()
