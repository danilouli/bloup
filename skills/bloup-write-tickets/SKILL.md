---
name: bloup-write-tickets
description: Break a plan, spec, or the current conversation into a set of tracer-bullet Lumpcode backlog items (tickets), each declaring its blocking edges, and publish them as `desc.yml` files. Parents land under the lump's `backlogItems/todo/` tree. Children land under an existing parent's `tickets/` directory.
---

# Write tickets

Break work that is too big for one `requirements.md` into **tickets**: tracer-bullet slices that each fit one Lumpcode backlog item and declare the tickets that **block** them. For a single, fully decided feature, use `bloup-write-requirements` instead.

## 1. Decide where the tickets land

Tickets live in one lump. Infer the lump from context (the lump discussed, the branch, an existing backlog path); ask once if it is ambiguous. Ask once whether these are new parents or children of an existing parent. A child needs a parent that already exists; do not create both in one pass unless asked.

```text
.lumpcode/lumps/<lump>/backlogItems/todo/<name>/                        # parent
.lumpcode/lumps/<lump>/backlogItems/todo/<parent>/tickets/<name>/       # child
```

A child of a parent already under `completed/` still goes in that parent's `tickets/`.

## 2. Draft vertical slices

Read the code first. Use the project's vocabulary, and put any prefactoring ("make the change easy, then make the easy change") first.

- Each slice cuts a narrow but complete path through every layer it needs, and is demoable or verifiable on its own.
- Each slice fits a single fresh context window.
- Each ticket lists only the tickets that genuinely gate it.

**Many small tickets beat a few big ones.**

- **Small.** A ticket creates or changes a handful of atoms (around five), in one domain when possible, and its pull request reads in minutes. Split a ticket over that budget, unless a part would no longer be verifiable on its own. Mutation testing and coverage run per atom, so a small ticket validates fast, and a blow-up costs one small ticket.
- **Independent.** Keep `dependsOn` to the tickets that truly gate the work, so siblings run in parallel. Independent also means not editing the same file: two siblings that each add a line to one shared list or config conflict when the second merges. If `expect.yml` edits a file another ticket creates, that creator belongs in `dependsOn`; the parent order list is prose, not a dependency edge.
- **Locked work groups a little more.** Every ticket that touches a protected path needs a human accept, so do not slice locked changes so finely that reviews pile up.

**Wide refactors** (one mechanical change whose radius breaks many call sites at once) are sequenced expand–contract instead: add the new form beside the old, migrate callers in batches that each stay green and are blocked by the expand, then delete the old form in a ticket blocked by every batch.

## 3. Quiz the user

Show a numbered list: title, blocked by, what it delivers, and whether it needs its own `requirements.md` (yes for a public API, non-trivial failure modes, cross-cutting ownership, or more than one reasonable approach). Ask whether the granularity, the blocking edges, and (for children) the parent are right. Iterate until approved.

## 4. Publish

One directory per ticket with a `desc.yml`. For each ticket that needs one, write `requirements.md` with `bloup-write-requirements`. When new parents split one feature, also write the feature's general `requirements.md` (see `bloup-write-requirements`). Do not modify an existing parent or requirements document, move a parent, or set `completedAt` on a ticket you are creating.

```yaml
# yaml-language-server: $schema=https://lumpcode.com/schemas/featureBacklogDesc.schema.json
name: wire-rate-limit-to-api
workflow: [testImpl, impl]
task: >-
  Apply the rate-limit helper to every public API endpoint so requests above
  the configured threshold return 429 with a Retry-After header.
learntFrom: false   # parents only
priority: 1
dependsOn:
  - add-rate-limit
```

| Field | Rule |
| --- | --- |
| `name` | The directory name: letters, digits, `-`, `_`. Stable, since it becomes the context name. Never ends in `_req`, `_testPlan`, or `_testImpl`. |
| `workflow` | Code tickets use `[testImpl, impl]`. `manualReq` only for an explicitly requested human requirements gate. `directImpl` for non-code work. |
| `task` | One or two sentences from the user's or operator's point of view. |
| `learntFrom` | Parents only, `false` when written. `bloup-update-memory` sets it to `true`. A child never has it. |
| `priority` | Lower runs sooner. Start at `0`. |
| `dependsOn` | A parent: names of parents in the same lump, or `<lump>/<name>` for another lump the user confirmed. A child: sibling names only. |
| `manual` | `true` for an umbrella parent that must not spawn implementation after its `completion` stage. |
| `completedAt` | Omitted until done, then an ISO date. A done parent moves to `backlogItems/completed/`; a done child stays and is only tagged. |

## After writing

- Verify every `name` matches its directory and every `dependsOn` points to a real ticket.
- Before a code ticket reaches `testImpl`, it needs `expect.yml` (`bloup-radius-expect`) and `expect-tests.yml` (`bloup-test-expect`).
