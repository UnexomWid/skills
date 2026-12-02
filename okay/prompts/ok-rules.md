# Okay: update the rules

The user ran `/ok-rules`. Replace the files in `.ok/` that the Okay plugin owns with this version of the plugin. The plugin's files are in `{{plugin}}`.

1. If the folder `.ok/` does not exist, tell the user that `/ok-init` sets up this project first. Then stop.
2. If `.ok/RULES.md` exists, copy it to `.ok/scratch/RULES.previous.md`.
3. Copy these files word for word, with one `cp` command each. Quote each path.
   - `{{plugin}}/templates/RULES.md` to `.ok/RULES.md`
   - `{{plugin}}/tools/agent_stats.py` to `.ok/tools/agent_stats.py`
   - `{{plugin}}/templates/gitignore` to `.ok/.gitignore`, only when `.ok/.gitignore` is missing
4. Do not touch `.ok/HANDOFF.md`, `.ok/WORKER.md` or `.ok/stages.md`.
5. Compare `.ok/scratch/RULES.previous.md` with the new `.ok/RULES.md`. Read the new `.ok/RULES.md` and follow it from now on.
6. Tell the user in at most 3 lines what changed: the old and the new version, and each rule that changed in what it makes an agent do. Say "No change" when the files are equal. If a rule in HANDOFF.md now repeats or contradicts the new RULES.md, name it in one more line, but do not edit HANDOFF.md.
