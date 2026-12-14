#!/usr/bin/env bash
[ $# -eq 4 ] || { echo "usage: agy.sh <model> <effort> <prompt file> <out dir>" >&2; exit 1; }
model=$1
effort=$2
prompt=$3
out=$4
export PATH="$PATH:$HOME/AppData/Local/agy/bin"
command -v agy >/dev/null || { echo "agy not found. Install Antigravity and sign in." >&2; exit 3; }

# Print mode never asks. With no deny rule agy may write files, so it can keep its own card.
agy --disable-slash-commands --output-format json --model "$model-$effort" \
  -p "Read $prompt and follow the instructions in it." >"$out/raw.json" </dev/null
status=$?

"${OK_PYTHON:-python}" -I - "$out/raw.json" "$out" <<'PY'
import json, os, sys
raw, out = sys.argv[1], sys.argv[2]
try:
    data = json.load(open(raw, encoding="utf-8"))
except (OSError, ValueError):
    sys.exit(4)
text = data.get("response") or ""
if data.get("status") != "SUCCESS" or not text.strip():
    sys.exit(4)
open(os.path.join(out, "answer.md"), "w", encoding="utf-8", newline="\n").write(text)
usage = data.get("usage") or data.get("stats") or {}
def number(*keys):
    return sum(value for key, value in usage.items() if key in keys and isinstance(value, int))
total = {"input": number("input_tokens", "inputTokens", "prompt_tokens"), "output": number("output_tokens", "outputTokens", "candidates_tokens"),
         "cacheRead": number("cached_tokens", "cachedTokens", "cache_read_tokens", "cache_read_input_tokens")}
if any(total.values()):
    json.dump(total, open(os.path.join(out, "tokens.json"), "w", encoding="utf-8"))
PY
parsed=$?
[ $status -eq 0 ] && exit $parsed
exit $status
