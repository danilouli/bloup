---
name: bloup-validation
description: Applies Bloup's deterministic checks before a merge, including architecture guards, atom tests, integration tests, test-first evidence, mutation testing, quality limits, and protected paths. Use when writing tests, preparing a merge, or changing capabilities, rulesets, base skills, the workflow config, or the package whitelist.
---

# Bloup validation

Every checked rule is in [references/checks.md](references/checks.md). Workflow switches live in `bloup.config.json`. Quality limits live in `.bloup/traits/config.json`. Read them; do not edit them. This skill is how to run the checks.

Architecture checks (`packages/guards/architecture-*`) run first; project checks (`packages/guards/bloupexp-*`, listed in `guards.project`) only add problems. The step list is in [checks.md](references/checks.md#guard-split).

## One command

`npm run validate -- <testImpl|impl|directImpl> <ticket-dir>` runs every check for a stage and reports each failing step. `--no-expects` is accepted for compatibility; expect files are indicative and do not change the checks. The Lump runs the same command. CI runs `npm run validate -- ci --base <merge-base>`. Tooling is always called through root npm scripts, never by file path, so a script can move without breaking the Lump, CI, or these docs. While a sibling ticket's test-first tests are merged but its implementation has not landed, the tests step skips them (they are listed as a warning); a ticket's own tests always run.

## testImpl

Write tests with `bloup-test-writing`, changing only test files (`*.test.ts`, `int.test/`). Expect files are guidance; validation runs each changed test file and writes `<ticket-dir>/test-first.json`. Each test must fail on behavior or on a module or export the requirements plan; any other load failure is refused, and at least one test must fail.

## impl: mutation proof

When `mutation.enabled` is false, skip this section. `check:mutations` exits without running a mutant, and the proof check passes. `mutation.replayKills: 0` is the other opt-out: verify can record kills, and replay runs none.

Mutation testing comes last: first make the [Quality](#quality) checks, typecheck, and lint pass, since refactoring an atom after its proof makes the proof stale.

For each atom the change requires (see [checks.md](references/checks.md#tests) for which; move-only atoms are exempt once that check exists):

1. `npm run check:mutations -- next <atom-dir> <ticket-dir>`, then `check-original <atom-dir> <ticket-dir>` after every `killed` or `survived`.
2. Repeat until `next` prints `exhausted`. A `discarded` mutant does not count.
3. After a survivor, strengthen its behavioral test and run `next` again. The same mutant is retried up to `mutation.maxRepairsPerSurvivor` times, then it counts against the score.
4. Finish with `restore <atom-dir> <ticket-dir>` and one final `check-original`.
5. `verify <ticket-dir>` checks the score and replays the recorded kills. A mutant selection of length zero does not fail that score.

The runner writes `<ticket-dir>/mutation-proof.json`; never edit it. Each proof hashes the domain's `int.test.ts` and everything it imports, so editing any of those files after a proof makes every atom of the domain stale: restore, edit, and run them again.

After `impl`, run `bloup-radius-drift` against both expects (when the lump uses them) and record both verdicts in `learnings.md`.

## Quality

`npm run bloup:quality -- --base <base>` and `npm run bloup -- check all`. Quality limits live in `.bloup/traits/config.json`. Who owns each rule, including the retired checks, is in [checks.md](references/checks.md).

## Protected paths

`npm run check:auto-merge -- <base> [head]` fails on protected paths unless `BLOUP_HUMAN_ACCEPT=1`. That flag is set only after a human accepts the pull request. Never set it yourself. Reachable `core/extensions` changes join that gate (`reachableGateEnabled`).

A green suite does not prove the feature matches its intent.
