# How a job runs

Core rule, adapted for Wirescout. Last edited: 2026-12-10.

"Ask Ken" means ask in the chat and wait for his answer. Never guess just to keep going.

## Who does what (Ken, 2026-12-10)

- Fable reviews and plans only: it reads files and writes reviews, plans and handover prompts. It never runs commands that build, test or change anything, never edits files, and never commits or pushes.
- Opus builds and runs: code changes, checks, commits and pushes, from the plan.
- A handover prompt for a Fable session says this in its first line.

## Before writing code

1. Read the docs `CLAUDE.md` points to for this kind of task ("Read when").
2. Say the task in 1–2 lines: what's wrong or wanted, and what "done" looks like. If you can't, the task is unclear: ask Ken.
3. For a bug:
    - Reproduce it first: a failing test, or a failing request.
    - Find the cause, not just the symptom.
4. Check who could be affected on live (see "Live impact" in `communication.md`).

**Projects, features and upgrades:**

- Write a plan first and stop.
- When the plan loads third-party code in the browser (analytics, chat widgets, fonts), list what can stop it working, such as ad blockers and privacy add-ons, and the fix (Ken, 2026-11-04).
- Start coding only after Ken says "approve" in the chat.
- Anything else, like "looks good", is not an approval.
- Ken can forget the keyword: whenever you wait for an approval, end the message with what it unlocks, e.g. `Say "approve" to commit and push.`

## Doing the work

- One update = one branch = one PR. An update can hold several jobs: Ken says which ones go together (Ken, 2026-11-12).
- Branch from the latest `origin/main`.
- Make the smallest change that fully solves the task.
- Problems found along the way: note them where `CLAUDE.md` says. Don't fix them in this branch.
- Dependencies:
    - Add or upgrade one only when the task needs it, and say why in the PR.
    - Install from the lockfile with the command README names. Change the lockfile only when changing dependencies.
    - Never run a tool that rewrites dependencies on its own (e.g. a forced audit fix).
- Stage files by name (`git add <path>`), never `git add -A` or `git add .`. The repo folder can hold personal files.
- Make small commits, each with a message that says why.
- Never commit before Ken has reviewed the changes. Leave them unstaged, list the changed files, and commit only when he says so. An "approve" to start coding is not an approval to commit.

## Testing

- Run every command README lists under "Before a PR" before opening one. Other checks: only when README says they apply.
- For a bug, add a test that fails before the fix and passes after, where that's feasible.
- Never weaken, skip, delete or rewrite a test just to make it pass. If a test looks wrong, say so and ask Ken.
- When the app or API can be run, check the change there too, not only in the unit tests.
- Report only what actually ran: the commands and their results. Say plainly what wasn't tested, and why.

## When to stop and ask Ken

- The task is unclear, or it needs a decision on product, money, data or direction.
- 3 attempts have failed (the ladder in `code-style.md`, "When something doesn't work").
- You can't reproduce the bug, can't run the tests, or can't verify the fix.
- The branch conflicts with `main`, or another open branch changes the same code.
- The change touches any of these:
    - database schema, content types or migrations
    - login, permissions or security
    - API response shapes (live apps depend on them)
    - payments or billing
    - dependency major upgrades
    - CI or deploy workflows
    - env variables or server config
    - crons, agents, or anything else that contacts users
    - deleting data, or files that production or Ken's local setup uses

## Changes to a live server file

When a fix needs a change to a file on a live server (for example the nginx site config), Ken applies it himself. Prepare the change and the exact steps.

When Ken runs a production step (migration push, function deploy, dashboard setting), record it in `docs/progress.md` in the same session, with the date. Never leave a production step unrecorded (Ken, 2026-11-03).

## The pull request

- **When to open one:** once per update, when its last job is done and Ken says "approve". Its jobs and the changes agreed along the way collect on the update's branch; don't open a PR for each one.
- **One concern per PR:** a PR holds only changes for its own update's jobs. Something unrelated found along the way (e.g. a bug in another feature) is a separate job: note it (see "Doing the work"), never fold it in.
- **The PR description, in this order:**
    1. **What and why:** 2–3 lines.
    2. **Live impact:** who could be affected, and what you checked.
    3. **Tested:** the commands and their results.
    4. **Not tested:** what, and why.
    5. **Before you merge:** everything that happens on live at merge, or "nothing special". That covers the deploy itself, migrations, schema changes, new env variables and crons.
        - Each step Ken runs comes with its exact command or click, where to run it (folder, branch) and the order. Never a step without its how (Ken, 2026-11-12).
    6. **How to undo:** revert the PR, plus any extra step.
- If the branch fell behind `main`, merge `origin/main` into it (no rebase: on a pushed branch that needs a force-push) and run the checks again before asking for review.

## Finishing (housekeeping)

- Delete what the task made that neither production nor future work needs: scratch scripts, debug output, temporary data, one-off docs.
- Commit only files that production or future work uses. Tests and reusable scripts count.
- Stop the servers and background jobs you started.
- Deleting files you didn't create: see "Irreversible actions" in `safety.md`.
- Branches:
    - Delete a branch once it's merged, locally and on GitHub.
    - Ask before deleting an unmerged branch.
    - Never delete `main`.
