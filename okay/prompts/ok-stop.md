# Okay: stop the session

The user ran `/ok-stop`, or the plugin ran it. The words: {{args}}

1. Start no new worker from now on.
2. Wait for each running worker to end, and set its mark as `.ok/RULES.md` says.
3. Run `python .ok/tools/notes.py open`. It lists the open rows of the notes on what paid off. Fill each row that it marks `ready`, as RULES.md "Get better" says. Leave the other rows open: the next session fills them.
4. Write `.ok/HANDOFF.md` as RULES.md "The handoff is the memory" says, then empty the journal with `mark.py --empty-journal`.
5. Play the sound that HANDOFF.md names for the end of work. Skip this step when it names none.
6. Tell the user in 1 line that the session can end, and that `/ok-continue` goes on in a new session.
