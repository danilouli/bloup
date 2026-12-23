---
name: bloup-update-memory
description: Mine learnings.md from completed parent tickets and their children, compare each expectation with the change that landed, reconcile .agents/memory with the current code, and update .agents/skills. Use when the user asks to update memory from completed tickets, harvest learnings, or sync skills after tickets complete.
---

# Update memory

Consider only completed parent tickets. For each one, read `learnings.md` on that parent and on its child tickets, compare each expectation with the change that landed, then update `.agents/memory` and, when the learning is a repeatable workflow, `.agents/skills`.

## Find completed parent tickets

Read `.dyod.json`.

- `parentTicketsFolders` lists the directories that contain parent tickets. Resolve each glob from the repo root.
- `ticketsFolderName` is the directory of child tickets inside a parent (here, `tickets`).

A parent ticket is a directory directly under `backlogItems/completed/`. It is completed when `desc.yml` `completedAt` is a non-empty ISO date. Ignore `todo/` and any parent whose `learntFrom` is `true`.

Child tickets are not selected on their own. For each parent, read `learnings.md` on the parent and on every child under `<parent>/<ticketsFolderName>/`. Skip a missing `learnings.md`.

After this skill has treated a parent, set that parent's `learntFrom` to `true`. Do not set `learntFrom` on a child.

## Expectation and landing

The expectation is the ticket's `desc.yml` (`task`), `requirements.md`, `expect.yml`, and `expect-tests.yml` when they exist. Read them in the ticket directory, or on the parent backlog item when the ticket does not have its own. If only `expect.yml` exists, use that file for both feature and tests.

The landing is the code and behavior `learnings.md` describes, checked against the files it names. When a learning claims a file or rule, open that file. If the code contradicts the learning, record what the code does and say so in the summary. Do not write the contradicted claim into memory.

Do not copy a ticket's story into memory. Generalize. From the learnings, the gap, and the adjustments, state the general rule that was learned: the rule that would apply the next time similar work shows up. Write that rule. Leave the ticket name, the one-off fix, and the session detail out of memory.

A repeatable workflow belongs in a skill, not in memory. Drop secrets and anything that only restates the root `AGENTS.md`.

## Update memory

Read `.agents/memory/AGENTS.md`. It lists the memory folders and what each one holds. Put the general rule in the matching file there. Update that file in place. Add a file only when no existing file owns the topic. When no listed folder fits, add a folder and record it in `.agents/memory/AGENTS.md`. Link to the type, schema, or module. Do not paste schemas. Do not edit the root `AGENTS.md`.

## Match the code

After the ticket pass, read every file under `.agents/memory`, including each folder index. Do this even when no parent was waiting.

For each factual sentence, open the module, type, or route it names. When the code disagrees, rewrite the sentence to what the code does. Delete a claim that names a file, symbol, or behavior that is gone. Do not keep a learning's wording after the tree has moved. A convention the code already breaks is not a rule: drop it, or state the exception the code has.

Do not paste schemas. Do not edit the root `AGENTS.md`.

## Update skills

A product fact belongs in memory, not in a skill.

- When a learning changes a workflow an existing skill in `.agents/skills` already owns, edit that skill.
- When a learning is a new repeatable workflow the agent would not already know, add `.agents/skills/<name>/SKILL.md` with `name` and a third-person `description` that says what the skill does and when to use it. Match the shape of the other skills in that folder.
- Do not add a skill for a single fact, a preference, or a one-time fix.

## Report

End with a summary of the memory updates. For each memory file that changed, say what it says now. Name any claim removed because the code no longer matches.

Then list the parent tickets treated, the child learnings read, and any skill created or edited. When the ticket pass and the code pass both change nothing, say that no memory or skill updates were made. Parents that were treated are still marked `learntFrom: true`.
