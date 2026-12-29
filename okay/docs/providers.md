# Providers

A provider is a source of worker models: an outside CLI (Codex, Antigravity) or the host itself (Claude). A worker is always a provider, a model and an effort.

## The format
A project holds 1 file `.ok/providers/<name>.json` per provider. The orchestrator writes it. `/ok-rules` never overwrites it.

```json
{
  "about": "What it can do, in 1 or 2 sentences: sees pictures, makes images, reads audio.",
  "icon": "🌠",
  "script": "codex.sh",
  "models": { "gpt-6.3-astra": ["medium", "high"] }
}
```

- `about`: required. What the provider is good at, and which company gets the project text.
- `models`: required. Each model name maps to the list of efforts it takes. The first model with its first effort is the cheap one that `check` uses.
- `script`: the script that starts the CLI. A path relative to the JSON file, or an absolute path. `.sh` runs in Git Bash, `.py` in Python, any other file runs as it is. The runner runs only a provider with a script.
- `host`: optional. The host whose own models these are (`claude`). A main session on that host starts them as subagents with its own worker tool. A file needs a `script`, a `host` or both.
- `icon`: optional. The icon of the card. The default is 🛰️.

The plugin holds examples in `providers/`: `codex.json` with `codex.sh`, `agy.json` with `agy.sh`, and `claude.json` (`host`, no script).

## The runner
`tools/run_provider.py` runs 1 prompt on 1 provider. Run it from the project folder, or give `--root <folder>` before the mode.

```
python .ok/tools/run_provider.py run <provider> <model> <effort> <prompt file> --title "<task id> <name>" [--timeout <s>] [--icon <emoji>] [--parent <agent>]
python .ok/tools/run_provider.py check [--timeout <s>]
```

`run` does this:
1. It refuses a provider with no script, an unknown model or effort, and a missing prompt file or script. Then nothing is written.
2. It writes the card `.ok/progress/<title slug>-<6 chars>.md` with the title, `Icon:`, `Model: <model> · <effort>`, `Agent: ext<10 hex>`, `Parent:` when given, and `Now: Thinking`.
3. It copies the prompt to `.ok/scratch/ext/<card name>/prompt.md` and adds the `<progress-file>` block, so that the tool keeps its own steps on the card. While `Now:` still says Thinking, the runner sets `Thinking, <n> min` each minute.
4. It starts the script and kills its whole process tree at the time limit (default 900 s).
5. It sets `Now: Done`, `Blocked: timeout` or `Blocked: failed`, and appends 1 line to `.ok/stats_outside.jsonl`. The line has the form of the Claude stats lines, plus `provider`. It has `tokens` only when the script wrote them. Then `tools/notes.py` next to it adds the run to `.ok/notes_<provider>.md`, worth open, and the runner prints `NOTE ...`. An open row with the same title gets 1 more run.
6. Its last line is `EXT_OK <answer file>` or `EXT_FAILED <why>`. The exit code is 0 or 2.

`check` asks each scripted provider for the one word OK with its cheap model, and prints `CHECK_OK`, `CHECK_FAILED` or `CHECK_NO_SCRIPT` per provider. It writes no card and no stats line. Its last line is `EXT_OK check passed for <n> providers` or `EXT_FAILED check failed for <names>`.

## The script
The runner calls `<script> <model> <effort> <prompt file> <out dir>` with the project as the current folder. The prompt is always a file, never text on the command line. `OK_PYTHON` holds the path of the runner's Python. The script:
- starts its tool with the model and the effort, and gives it the prompt file;
- writes the final answer to `<out dir>/answer.md`;
- writes `<out dir>/tokens.json` as `{"input": n, "output": n, "cacheRead": n, "cacheWrite": n}` when the tool reports tokens, and no file when it does not;
- exits with 0 only when the answer is there.
Its stdout and stderr go to `<out dir>/log.txt`. It needs no card, no stats and no time limit: the runner does these.

## Add a provider
1. Write `<name>.sh` from `providers/codex.sh`: start the CLI with no prompt that waits for a user, read the answer and the tokens.
2. Write `.ok/providers/<name>.json` with `about`, `models` and `script`.
3. Run `python .ok/tools/run_provider.py check`. It must end with `EXT_OK`.
4. Tell the user 1 time that the project text goes to that company.
