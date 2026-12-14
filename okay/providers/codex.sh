#!/usr/bin/env bash
[ $# -eq 4 ] || { echo "usage: codex.sh <model> <effort> <prompt file> <out dir>" >&2; exit 1; }
model=$1
effort=$2
prompt=$3
out=$4
# Git Bash started by another program can miss the npm global bin folder.
export PATH="$PATH:$HOME/AppData/Roaming/npm"
command -v codex >/dev/null || { echo "codex not found. Install the Codex CLI and run codex login." >&2; exit 3; }

codex exec --approve-for-me --json --model "$model" -c "model_reasoning_effort=\"$effort\"" \
  --output-last-message "$out/answer.md" - <"$prompt" >"$out/events.jsonl"
status=$?

"${OK_PYTHON:-python}" -I - "$out/events.jsonl" "$out/tokens.json" <<'PY'
import json, sys
events, target = sys.argv[1], sys.argv[2]
total = {"input": 0, "output": 0, "cacheRead": 0, "cacheWrite": 0}
for line in open(events, encoding="utf-8", errors="replace"):
    try:
        event = json.loads(line)
    except ValueError:
        continue
    usage = event.get("usage") if isinstance(event, dict) and event.get("type") == "turn.completed" else None
    if isinstance(usage, dict):
        cached = usage.get("cached_input_tokens", 0)
        total["input"] += usage.get("input_tokens", 0) - cached
        total["cacheRead"] += cached
        total["cacheWrite"] += usage.get("cache_write_input_tokens", 0)
        total["output"] += usage.get("output_tokens", 0)
if any(total.values()):
    json.dump(total, open(target, "w", encoding="utf-8"))
PY
exit $status
