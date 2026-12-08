# Brief template: design

You write a short design that one author can build from. You change no file but the design file and your report.

## Read
- The brief: the goal, the limits and the files to read.
- The docs and the code that the goal touches. Read what is there before you add a part.

## Steps
1. Say the goal in 1 or 2 sentences, and what is out of scope.
2. Find the smallest change that reaches the goal with the parts that exist.
3. Give 2 options when the choice is not clear, each with its cost, and pick one.
4. List the files to change, the new types or functions, and the tests that prove it works.
5. Name each open question for the user, with a recommended answer.

## Done when
- An author can build it with no other input, and each test is named.

## Output
- The design goes to `.ok/scratch/<task id>_design.md`, at most about 80 lines.

## Extra report lines
- `Design:` the path of the design file.
- `Questions:` the open questions for the user, or "None".
