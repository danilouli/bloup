---
name: bloup-radius-drift
description: >-
  Measures how far a branch or PR drifted from an expect.yml: files, sizes, and
  listed symbols. Explains the gaps. Use when the user asks to check drift,
  compare against expect.yml, or run /bloup-radius-drift. Helps the reviewer focus
  on the changes that look most unexpected.
---

# Drift

Compare the current branch (and its PR, if any) to an `expect.yml` ([format](../bloup-radius-expect/references/format.md)). Stay on drift from that contract; this is not a general code review. For a code ticket, run it separately for `expect.yml` and `expect-tests.yml`; `bloup-capture-learnings` records both verdicts.

## Resolve the expect

Use the path the user named. Otherwise score each `expect.yml` in the repo (`git ls-files '*expect.yml'` plus untracked matches) by folder name in the branch or PR title and by overlap with the changed files. Use a clear winner and say why; on a tie, list the candidates and ask. Read it in full.

## Measure

Run the checker from this skill directory:

```bash
node scripts/check-expect.mjs --expect <path-to-expect.yml> [--base <ref>] [--json]
```

It scores files, sizes, and listed symbols. You judge intent by reading the diffs of listed files and of material extras. Use the PR base when a PR exists, otherwise `origin/main`, then `main`. If the worktree is dirty, say so; the review is the committed range unless the user asks otherwise. The ticket's own files (`desc.yml`, the expects, proofs) in the diff are normal, not extras.

| Signal | Flag when |
| --- | --- |
| **Missing** | A listed path has no diff. If a listed file is far under its estimate and an unlisted file does the same work, read that extra first: it may be a delegate the expect never named. |
| **Extra** | A changed path is not listed, especially a large or unrelated one. A test or barrel that clearly serves a listed file is a note, not a finding. |
| **Over / under** | Actual `-/+` is about 2× and at least 20 lines off, or a small estimate became a rewrite. Tighter on `src/` than on tests. |
| **Intent** | The diff does not do what `desc` says. |
| **Symbol** | A listed symbol did not move as declared. Unlisted symbols are not findings. |

## Output (chat only)

Do not post GitHub review comments unless asked.

- **Expect**: the path and how it was chosen; quote its `desc`.
- **Fit**: one row per listed path, then extras: file, expected `-/+`, actual `-/+`, symbols, match / drift / missing.
- **Findings**: missing, extra, over/under, intent, symbol. Skip empty groups.
- **Verdict**: `matches` (listed work present, sizes close, symbols moved), `close` (small extras or modest size misses), or `drifted` (missing work, large unlisted surface, intent mismatch, or a symbol that did not move), plus one sentence.
