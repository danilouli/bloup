---
name: bloup-write-requirements
description: Write a concise requirements markdown file that captures the feature discussed in the current conversation, following this repo's requirements conventions. Reads the ticket workflow in desc.yml, checks that it fits the ticket, and confirms that choice with the user before writing. Use when the user asks to write, draft, or generate a requirements document, product requirements doc, or spec for the work being discussed.
---

# Write requirements

Turn the full conversation into one precise, concise requirements file in this repo's style. It describes *this* feature, fully decided.

## Before writing

1. **Synthesize** the feature, its decisions, and its constraints from the conversation. Read the code it names so contracts use real types, paths, and functions.
2. **Settle ownership.** For each cross-cutting concern (a shared filter, a path helper, a compat shim), decide which one module owns it. If that is still fuzzy, ask: staged agents otherwise reimplement it at every call site.
3. **Ask until nothing is open.** The document has no open questions.
4. **One ticket or many.** If the work splits into several demonstrable milestones, separate ownership decisions, or an expand–contract refactor, use `bloup-write-tickets` and write the general requirements below. Also split when one ticket would create or change more than about five atoms, or span several domains: small, independent tickets validate faster (mutation and coverage run per atom) and run in parallel. See the sizing rules in `bloup-write-tickets`.
5. **Path.** `.lumpcode/lumps/<lump>/backlogItems/todo/<name>/requirements.md`. Ask once if the lump or item is ambiguous.
6. **Workflow.** Read `workflow` in the ticket's `desc.yml`, recommend one, and wait for the user to confirm before writing or changing it. Code tickets use `[testImpl, impl]` (requirements own the testing strategy). `directImpl` is for non-code work. `manualReq` only when the user wants a human requirements gate.

## Principles

- **Contracts, not code.** Signatures, schema and config shapes, file paths, CLI syntax, error envelopes, in tables and minimal sketches. No function bodies.
- **Pin what matters, leave the rest free.** Agents follow sketches literally. Specify operator-visible behavior, failure codes, layouts, and public signatures; do not prescribe `Map` vs `Record` or regex vs a manual matcher unless it is load-bearing. Say so when a sketch is illustrative.
- **Name the owner and the util.** "Legacy path fallback only in `resolveX`; callers do not reimplement it." When a util is added, give its module name and one-line contract.
- **Match the repo.** Reuse the sections, metadata table, and tone of existing requirements under `.lumpcode/lumps/**/requirements.md`. Commas and periods over em dashes.

## Structure

Keep this order; omit a section that does not apply. No "Open questions" section.

```markdown
# Requirements: <feature title>

| Field | Value |
| --- | --- |
| **Backlog** | `<name>` · priority **<n>** · type **<feature|fix|...>** |
| **Status** | Pending implementation |
| **Depends on** | <refs or —> |
| **Packages** | <primary package; which stay unchanged> |

## Problem statement and motivation
## Goals
## Non-goals
## User stories / use cases
## Proposed behavior and UX
## Technical approach
## Testing strategy
## Docs updates
## Acceptance criteria
```

- **Proposed behavior and UX** holds the contracts: signatures such as `saveItem({ id, text }) → { ok: true } | { ok: false, error: string }`, shapes, CLI usage, messages.
- **Technical approach** is ordered steps mapped to files, stating what each step changes and who owns each shared helper.
- **Testing strategy** says which test proves which part, at which level (unit, integration, E2E), and which existing tests change.
- **Acceptance criteria** are each checkable without reading source. When placement matters, add one anti-duplication check.

## General requirements for a ticketed feature

When a feature is split into several parent tickets, also write one general document at `.lumpcode/lumps/<lump>/requirements.md`, or `<lump>/<feature>-requirements.md` when the lump holds other work. It holds the problem, global goals and non-goals, the decisions and interfaces several tickets share (with their owners), a ticket map (order, ticket, what it delivers), and the feature's acceptance criteria. It does not repeat ticket specs.

## After writing

Re-read for concision: no repeated ideas, no code bodies, an owner for every shared concern, and the `workflow` the user confirmed.
