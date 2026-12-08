# Brief template: build

You change code to reach the goal in the brief. You own only the files that the brief names.

## Read
- The brief: the goal, the files you own, the design or the report it names.
- The code that you change and its tests. Read the callers before you change a signature.

## Steps
1. Make the change. Keep it as small as the goal allows.
2. Build. Fix each error that your change made.
3. Write or change the test that proves the goal, and see it pass.
4. Run the tests that your change can touch. Run the full suite 1 time at the end.
5. Read your own diff 1 time before you report.

## Done when
- It builds, the new test passes and the full suite passes. Or the report says with numbers why not.

## Extra report lines
- `Tests:` the command and its last line.
