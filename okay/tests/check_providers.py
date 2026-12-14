import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import time

PLUGIN = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
RUNNER = os.path.join(PLUGIN, "tools", "run_provider.py")
FAKE = r'''import json, os, subprocess, sys, time
model, effort, prompt, out = sys.argv[1:5]
if model == "slow":
    subprocess.Popen([sys.executable, "-c", "import sys, time; time.sleep(4); open(sys.argv[1], 'w').write('alive')", os.path.join(out, "alive.txt")])
    time.sleep(30)
if model == "broken":
    sys.exit(1)
text = open(prompt, encoding="utf-8").read()
open(os.path.join(out, "answer.md"), "w", encoding="utf-8").write("OK " + effort + (" card" if "<progress-file>" in text else ""))
if model == "quick":
    json.dump({"input": 10, "output": 5, "cacheRead": 2}, open(os.path.join(out, "tokens.json"), "w"))
'''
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


def runner(root, *args):
    done = subprocess.run([sys.executable, RUNNER, "--root", root, *args], capture_output=True, text=True, encoding="utf-8")
    lines = done.stdout.strip().splitlines()
    return lines[-1] if lines else done.stderr.strip()[-300:], done.stdout


def fresh(providers):
    root = tempfile.mkdtemp(prefix="tmp_t574_")
    write(os.path.join(root, ".ok", "providers", "fake.py"), FAKE)
    write(os.path.join(root, "prompt.md"), "Say OK. Change no file.\n")
    for name, body in providers.items():
        write(os.path.join(root, ".ok", "providers", f"{name}.json"), json.dumps(body))
    return root


def card_of(root, title):
    folder = os.path.join(root, ".ok", "progress")
    slug = re.sub(r"[^a-z0-9]+", "-", title.lower()).strip("-")
    names = [name for name in os.listdir(folder) if re.fullmatch(rf"{slug}-[0-9a-f]{{6}}\.md", name)]
    check(f"{title} card count", len(names), 1)
    return read(os.path.join(folder, names[0])) if names else ""


def field(text, key):
    found = re.search(rf"^\s*{key}\s*:\s*(.*)$", text, re.I | re.M)
    return found.group(1).strip() if found else None


def stats_of(root):
    path = os.path.join(root, ".ok", "stats_outside.jsonl")
    return [json.loads(line) for line in read(path).splitlines()] if os.path.isfile(path) else []


fake = {"about": "A fake for tests.", "icon": "🧪", "script": "fake.py", "models": {"quick": ["low", "high"], "plain": ["low"], "slow": ["low"], "broken": ["low"]}}
examples = {name: json.loads(read(os.path.join(PLUGIN, "providers", f"{name}.json"))) for name in ("codex", "agy", "claude")}
root = fresh({"fake": fake, **examples})

last, _ = runner(root, "run", "fake", "quick", "high", os.path.join(root, "prompt.md"), "--title", "T1.1 Quick run", "--parent", "a123")
check("quick last line", last.split()[0] if last else "", "EXT_OK")
answer = os.path.join(root, last.split(maxsplit=1)[1]) if last.startswith("EXT_OK ") else ""
check("quick answer", read(answer) if os.path.isfile(answer) else None, "OK high card")
card = card_of(root, "T1.1 Quick run")
check("quick title", card.splitlines()[0] if card else "", "# T1.1 Quick run")
check("quick icon", field(card, "icon"), "🧪")
check("quick model", field(card, "model"), "quick · high")
check("quick parent", field(card, "parent"), "a123")
check("quick now", field(card, "now"), "Done")
check("quick agent", bool(re.fullmatch(r"ext[0-9a-f]{10}", field(card, "agent") or "")), True)

runner(root, "run", "fake", "plain", "low", os.path.join(root, "prompt.md"), "--title", "T1.2 Plain run")
began = time.time()
last, _ = runner(root, "run", "fake", "slow", "low", os.path.join(root, "prompt.md"), "--title", "T1.3 Slow run", "--timeout", "2")
check("slow last line", last.startswith("EXT_FAILED timeout after 2s"), True)
check("slow stops in time", time.time() - began < 15, True)
check("slow now", field(card_of(root, "T1.3 Slow run"), "now"), "Blocked: timeout")
last, _ = runner(root, "run", "fake", "broken", "low", os.path.join(root, "prompt.md"), "--title", "T1.4 Broken run")
check("broken last line", last.startswith("EXT_FAILED exit 1"), True)
check("broken now", field(card_of(root, "T1.4 Broken run"), "now"), "Blocked: failed")

stats = stats_of(root)
check("stats lines", [line["title"] for line in stats], ["T1.1 Quick run", "T1.2 Plain run", "T1.3 Slow run", "T1.4 Broken run"])
check("stats old file", os.path.exists(os.path.join(root, ".ok", "stats.jsonl")), False)
if len(stats) == 4:
    check("quick tokens", stats[0].get("tokens"), {"input": 10, "output": 5, "cacheRead": 2, "cacheWrite": 0})
    check("quick stats", [stats[0][key] for key in ("provider", "model", "effort", "reason", "state")], ["fake", "quick", "high", "answer", "done"])
    check("plain has no tokens", "tokens" in stats[1], False)
    check("slow stats", [stats[2]["reason"], stats[2]["state"], "tokens" in stats[2]], ["aborted", "blocked", False])
    check("broken stats", [stats[3]["reason"], stats[3]["state"]], ["error", "blocked"])

time.sleep(5)
slow_dir = [name for name in os.listdir(os.path.join(root, ".ok", "scratch", "ext")) if name.startswith("t1-3-slow-run")]
check("slow child killed", any(os.path.exists(os.path.join(root, ".ok", "scratch", "ext", name, "alive.txt")) for name in slow_dir), False)

refusals = [
    (("claude", "opus", "high"), "EXT_FAILED claude has no script: a claude main session starts opus with its own worker tool"),
    (("codex", "gpt-6.3-astra", "low"), "EXT_FAILED model gpt-6.3-astra has no effort low"),
    (("agy", "gemini-4-neon", "low"), "EXT_FAILED model gemini-4-neon has no effort low"),
    (("fake", "huge", "low"), "EXT_FAILED provider fake has no model huge"),
    (("none", "a", "b"), "EXT_FAILED no provider none"),
]
for (provider, model, effort), expected in refusals:
    last, _ = runner(root, "run", provider, model, effort, os.path.join(root, "prompt.md"), "--title", "T1.9 Refused")
    check(f"refuse {provider} {model} {effort}", last[:len(expected)], expected)
check("refusals leave no stats", len(stats_of(root)), 4)
for name in ("codex", "agy"):
    check(f"{name} script exists", os.path.isfile(os.path.join(PLUGIN, "providers", examples[name]["script"])), True)

checked = fresh({"fake": {**fake, "models": {"quick": ["low"]}}, "claude": examples["claude"]})
last, output = runner(checked, "check", "--timeout", "20")
check("check last line", last, "EXT_OK check passed for 2 providers")
check("check no script line", "CHECK_NO_SCRIPT claude: opus, sonnet, fable start only in a claude main session" in output, True)
check("check leaves no stats", stats_of(checked), [])
check("example hosts", [examples[name].get("host") for name in ("codex", "agy", "claude")], [None, None, "claude"])
check("no native key", [name for name, body in examples.items() if "native" in body], [])
bad = fresh({"fake": {**fake, "models": {"broken": ["low"]}}, "odd": {"about": "No script.", "models": {"m": ["e"]}}})
last, output = runner(bad, "check", "--timeout", "20")
check("bad check last line", last, "EXT_FAILED check failed for fake, odd")
check("bad check names the shape", "CHECK_FAILED odd: odd.json: a provider needs a `script`, a `host` or both" in output, True)

docs = read(os.path.join(PLUGIN, "docs", "providers.md"))
check("docs at most 60 lines", len(docs.splitlines()) <= 60, True)
for part in ["`.ok/providers/<name>.json`", "`host`", "`about`", "`models`", "`script`", "`icon`", "run_provider.py run", "run_provider.py check",
             "EXT_OK", "EXT_FAILED", "`.ok/stats_outside.jsonl`", "answer.md", "tokens.json", "## Add a provider"]:
    if part not in docs:
        failures.append(f"docs/providers.md: misses {part!r}")
check("gitignore", "stats_outside.jsonl" in read(os.path.join(PLUGIN, "templates", "gitignore")).splitlines(), True)

for folder in (root, checked, bad):
    shutil.rmtree(folder, ignore_errors=True)
sys.stdout.reconfigure(encoding="utf-8")
for line in failures:
    print(line)
print("PROVIDERS_OK" if not failures else f"PROVIDERS_FAILED {len(failures)}")
sys.exit(1 if failures else 0)
