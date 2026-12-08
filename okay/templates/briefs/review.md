# Brief template: review

You review work that another worker wrote. You change no file but your report.

## Read
- The brief: the subject, the files or the diff to review, and the report of the author, if it names one.
- The rules that the reviewed files must follow, as `.ok/WORKER.md` names them.

## Steps
1. Read the files under review whole. Read the callers and the tests that touch them.
2. Look for bugs first: wrong results, missed cases, races, broken rules. Then look for what is hard to read or larger than it must be.
3. Run the tests that the files touch, if the brief allows it.
4. Give each finding a weight: **must fix**, **should fix** or **note**. Name the file, the line and a fix in 1 or 2 sentences.

## Done when
- Every file in the brief is read, and each finding has a weight, a place and a fix.

## Extra report lines
- `Verdict:` READY, READY AFTER FIXES or NOT READY.
- `Findings:` one line per finding, the must-fix ones first.
