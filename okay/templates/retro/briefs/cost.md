# Lens: cost

Question: where did the tokens and the time go?

Numbers only, by scripts. Write each script to `.ok/scratch/retro/`.
- Tokens and wall time per kind of task, per model and per week. The share of the orchestrator.
- Blocked and resumed runs by cause.
- The 15 most costly tasks and what they share.
- For each change that aimed to save, the numbers before and after.
- The 3 changes that save the most from day 1. The saving rule that costs more than it brings.

Sources: `.ok/stats.jsonl`, `.ok/stats_outside.jsonl`, `python .ok/tools/agent_stats.py --totals --all`, and each token tool that HANDOFF.md names.
