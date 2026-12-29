import bisect
import glob
import json
import os
import re
import sys
from datetime import datetime

ASSISTANT_TAIL = 500
ANSWER_LIMIT = 1500
MESSAGE_LIMIT = 8000
# A message typed during a turn is not a user row. It sits inside a reminder block of a later row.
MID_WORK_MARK = "The user sent a new message while you were working:"
MID_WORK_ENDS = ("This is how Claude Code surfaces", "</system-reminder>")
TOOL_BLOCKS = ("tool_use", "tool_result")
TOOL_KEYS = ("input", "toolUseResult")

STRIP_BLOCKS = re.compile(
    r"<(system-reminder|ide_opened_file|local-command-stdout|local-command-caveat|command-message)>.*?</\1>",
    re.S,
)
SKILL_ADDED = re.compile(r"What the user added: (.*?)\n\s*\n1\. ", re.S)
IMAGE_LINE = re.compile(r"\[Image: source: [^\]]*\]")
COMMAND = re.compile(r"<command-name>(.*?)</command-name>.*?<command-args>(.*?)</command-args>", re.S)


def transcripts_folder(cwd):
    root = os.path.normpath(os.path.join(os.path.expanduser(os.environ.get("CLAUDE_CONFIG_DIR", "~/.claude")), "projects"))
    name = re.sub(r"[^A-Za-z0-9]", "-", os.path.abspath(cwd))
    if os.path.isdir(root):
        for entry in os.listdir(root):
            if entry.lower() == name.lower():
                return os.path.join(root, entry)
    return os.path.join(root, name)


def moment(stamp):
    return datetime.fromisoformat(stamp.replace("Z", "+00:00")).astimezone()


def local_time(stamp):
    return moment(stamp).strftime("%Y-%m-%d %H:%M") if stamp else ""


def turn_kind(kind, text):
    if kind == "ANSWER":
        return "answer"
    if kind.startswith("USER ("):
        return "mid work"
    return "interrupt" if text == "[INTERRUPT]" else "typed"


def turn_rows(number, entries, assistant_stamps):
    replies = sorted(moment(stamp).timestamp() for stamp in assistant_stamps)
    times = [moment(stamp).timestamp() if stamp else None for stamp, _, _, _ in entries]
    kinds = [turn_kind(kind, text) for _, kind, text, _ in entries]
    rows = []
    for index, (stamp, _, text, _) in enumerate(entries):
        now = times[index]
        waited = answered = ""
        if now is not None:
            before = bisect.bisect_left(replies, now)
            if before:
                waited = str(round(now - replies[before - 1]))
            following = [times[later] for later in range(index + 1, len(entries))
                         if kinds[later] in ("typed", "mid work") and times[later] is not None]
            limit = bisect.bisect_left(replies, following[0]) if following else len(replies)
            if limit and replies[limit - 1] > now:
                answered = str(round(replies[limit - 1] - now))
        rows.append("\t".join([str(number), local_time(stamp), kinds[index], str(len(text)), waited, answered]))
    return rows


def text_of(content):
    if isinstance(content, str):
        return content
    parts = []
    for block in content or []:
        if isinstance(block, dict) and block.get("type") == "text":
            parts.append(block.get("text", ""))
    return "\n".join(parts)


def clean_user_text(raw):
    added = SKILL_ADDED.search(raw)
    if added:
        return "[with /ok command] " + added.group(1).strip()
    command = COMMAND.search(raw)
    if command:
        name, args = command.group(1).strip(), command.group(2).strip()
        if name in ("/clear", "/compact", "/model", "/usage", "/context", "/effort", "/fast"):
            return ""
        return (name + " " + args).strip() if args else ""
    text = STRIP_BLOCKS.sub("", raw).strip()
    if text.startswith("<task-notification") or text.startswith("Caveat:"):
        return ""
    if "<agent-message" in text or "<teammate-message" in text:
        return ""
    text = IMAGE_LINE.sub("[image]", text)
    if text.startswith("# Okay:") or text.startswith("This session is being continued"):
        return ""
    if text.startswith("[Request interrupted"):
        return "[INTERRUPT]"
    return text


def question_answers(result_block):
    content = result_block.get("content")
    text = text_of(content) if not isinstance(content, str) else content
    return text.strip()[:ANSWER_LIMIT]


def mark_texts(node, found):
    if isinstance(node, dict):
        if node.get("type") in TOOL_BLOCKS:
            return
        for key, value in node.items():
            if key in TOOL_KEYS:
                continue
            if key == "text" and isinstance(value, str) and MID_WORK_MARK in value:
                found.append(value)
            else:
                mark_texts(value, found)
    elif isinstance(node, list):
        for value in node:
            mark_texts(value, found)


def mid_work_messages(row):
    texts = []
    mark_texts(row, texts)
    found = []
    for text in texts:
        for chunk in text.split(MID_WORK_MARK)[1:]:
            for end in MID_WORK_ENDS:
                chunk = chunk.split(end)[0]
            typed = " ".join(chunk.split())
            if typed:
                found.append(typed)
    return found


def read_session(path):
    entries = []
    stats = {"user": 0, "interrupts": 0, "compactions": 0, "assistant_turns": 0, "questions": 0, "mid_work": 0}
    first_time = last_time = None
    last_assistant_text = ""
    question_ids = {}
    seen_mid_work = set()
    assistant_stamps = []
    with open(path, encoding="utf-8", errors="replace") as handle:
        for line in handle:
            try:
                row = json.loads(line)
            except ValueError:
                continue
            if not isinstance(row, dict):
                continue
            if MID_WORK_MARK in line:
                for typed in mid_work_messages(row):
                    if typed not in seen_mid_work:
                        seen_mid_work.add(typed)
                        stats["user"] += 1
                        stats["mid_work"] += 1
                        entries.append((last_time, "USER (typed while the orchestrator worked)", typed, ""))
            if row.get("isSidechain"):
                continue
            stamp = row.get("timestamp")
            if stamp:
                first_time = first_time or stamp
                last_time = stamp
            kind = row.get("type")
            message = row.get("message") or {}
            content = message.get("content")
            if kind == "assistant":
                stats["assistant_turns"] += 1
                if stamp:
                    assistant_stamps.append(stamp)
                spoken = text_of(content).strip()
                if spoken:
                    last_assistant_text = spoken
                for block in content if isinstance(content, list) else []:
                    if block.get("type") == "tool_use" and block.get("name") == "AskUserQuestion":
                        asked = [q.get("question", "") for q in (block.get("input") or {}).get("questions", [])]
                        question_ids[block.get("id")] = asked
                continue
            if kind != "user":
                continue
            if row.get("isCompactSummary"):
                stats["compactions"] += 1
                continue
            if isinstance(content, list):
                for block in content:
                    if block.get("type") == "tool_result" and block.get("tool_use_id") in question_ids:
                        stats["questions"] += 1
                        entries.append((stamp, "ANSWER", question_answers(block), ""))
            raw = text_of(content)
            if row.get("isMeta") and "What the user added:" not in raw:
                continue
            cleaned = clean_user_text(raw)
            if not cleaned:
                continue
            if len(cleaned) > MESSAGE_LIMIT:
                cleaned = cleaned[:1200] + f"\n[cut {len(cleaned) - 1200} chars of pasted text]"
            if cleaned == "[INTERRUPT]":
                stats["interrupts"] += 1
            else:
                stats["user"] += 1
            entries.append((stamp, "USER", cleaned, last_assistant_text[-ASSISTANT_TAIL:]))
            last_assistant_text = ""
    return first_time, last_time, stats, entries, assistant_stamps


def main():
    if len(sys.argv) < 2:
        print("USER_MESSAGES_FAILED usage: user_messages.py <out dir> [transcripts folder]")
        sys.exit(1)
    out_dir = sys.argv[1]
    folder = sys.argv[2] if len(sys.argv) > 2 else transcripts_folder(os.getcwd())
    if not os.path.isdir(folder):
        print(f"USER_MESSAGES_FAILED no transcripts folder {folder}")
        sys.exit(1)
    os.makedirs(out_dir, exist_ok=True)
    sessions = []
    for path in glob.glob(os.path.join(folder, "*.jsonl")):
        first_time, last_time, stats, entries, assistant_stamps = read_session(path)
        if first_time and entries:
            sessions.append((first_time, last_time, path, stats, entries, assistant_stamps))
    sessions.sort(key=lambda session: session[:3])
    by_day = {}
    index_lines = [f"# transcripts: {folder}"]
    mid_work_lines = []
    turns = ["session\tlocal_time\tkind\tchars\torchestrator_waited_s\tuser_waited_s"]
    for number, (first_time, last_time, path, stats, entries, assistant_stamps) in enumerate(sessions, 1):
        day = local_time(first_time)[:10]
        size_mb = os.path.getsize(path) / 1e6
        turns.extend(turn_rows(number, entries, assistant_stamps))
        head = (
            f"## Session {number} {local_time(first_time)} to {local_time(last_time)} "
            f"file={os.path.basename(path)[:8]} size={size_mb:.1f}MB user_msgs={stats['user']} "
            f"interrupts={stats['interrupts']} compactions={stats['compactions']} "
            f"assistant_turns={stats['assistant_turns']} modal_answers={stats['questions']} mid_work={stats['mid_work']}"
        )
        index_lines.append(head[3:])
        lines = [head, ""]
        for stamp, kind, text, before in entries:
            if kind == "USER" and before:
                lines.append(f"(assistant said before, tail) {before}")
            lines.append(f"### {kind} {local_time(stamp)}")
            if kind.startswith("USER ("):
                mid_work_lines.append(f"[{local_time(stamp)}] {text}")
            lines.append(text)
            lines.append("")
        by_day.setdefault(day, []).extend(lines)
    total = 0
    for day, lines in sorted(by_day.items()):
        body = "\n".join(lines)
        total += len(body)
        with open(os.path.join(out_dir, f"user_{day}.md"), "w", encoding="utf-8") as handle:
            handle.write(body)
    with open(os.path.join(out_dir, "index.txt"), "w", encoding="utf-8") as handle:
        handle.write("\n".join(index_lines) + "\n")
    with open(os.path.join(out_dir, "mid_work.txt"), "w", encoding="utf-8") as handle:
        handle.write("\n".join(mid_work_lines) + "\n")
    with open(os.path.join(out_dir, "turns.tsv"), "w", encoding="utf-8") as handle:
        handle.write("\n".join(turns) + "\n")
    print(f"mid_work={len(mid_work_lines)}")
    print(f"sessions={len(sessions)} days={len(by_day)} chars={total}")
    print("USER_MESSAGES_OK")


if __name__ == "__main__":
    main()
