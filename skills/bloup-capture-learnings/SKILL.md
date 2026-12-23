---
name: bloup-capture-learnings
description: Write a ticket's learnings.md from the commit that landed, the requirements and both expect contracts, implementation and test drift, and the adjustments made precise in the session. Use when the user asks to capture learnings, write learnings.md, or record how a ticket landed against its expectation.
---

# Capture learnings

Write `learnings.md` on the ticket. It records what was expected, what the commit landed, both drift verdicts, where those differ, and what this session discussed and made precise as adjustments.

## Which ticket

Read `.dyod.json`.

- `parentTicketsFolders` lists the directories that contain tickets. Resolve each glob from the repo root.
- `ticketsFolderName` is the directory that holds tickets (here, `tickets`).

Use the ticket this session implemented. If the user names one, use that. If more than one ticket could match, ask once.

Write `learnings.md` in that ticket directory. If the file already exists, update it in place.

## Expectation

Read the ticket's `desc.yml`, `requirements.md`, `expect.yml` (implementation files), and `expect-tests.yml` (test files) when they exist. Read them in the ticket directory, or on the parent backlog item when this item has none. If only `expect.yml` exists, that file is the whole expectation (legacy).

A code ticket is expected to have both contracts. A missing contract is a process gap to record, not something to omit silently. Non-code `directImpl` tickets do not need expects.

## What landed

Read the commit for this work. Use the commit the user names. Otherwise use the latest commit on the branch that contains this ticket's change. Inspect that commit's diff. Do not pull in unrelated commits.

When a path in the expectation is missing from the diff, say so. When the diff does something the expectation does not mention, say so.

## Drift

For a code ticket, use `bloup-radius-drift` separately against `expect.yml` and `expect-tests.yml` on the landed commit before writing `learnings.md`. Record each verdict (`matches`, `close`, or `drifted`) and its material findings. If a required expect is absent, record that as a process gap instead of inventing a verdict.

Do not rewrite either expect retrospectively to make the result match. An explicit contract adjustment belongs in `Adjustments`, with the original drift still recorded.

## Session

From this session, keep what was discussed and made precise as an adjustment: a correction, a scope change, or a decision that changed the expectation or the implementation. Leave out the rest of the chat.

## learnings.md

```markdown
# Learnings

## Expected
What `desc.yml`, `requirements.md`, `expect.yml`, and `expect-tests.yml` asked for.

## Landed
What the commit actually changed. Name the files.

## Drift
Implementation and test verdicts, with material findings. Note missing contracts or non-code exemption.

## Gap
Where the landing differs from the behavioral expectation. Omit this section when they match.

## Adjustments
What the session discussed and made precise. Omit this section when the session added nothing.
```

Keep each section short. No secrets. No play-by-play of the chat.
