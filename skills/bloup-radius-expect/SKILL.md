---
name: bloup-radius-expect
description: >-
  Drafts an expect.yml scope contract (files, +/- line estimates, create/update/delete
  symbols) from a requirement or conversation, before any code is written. Use when
  the user asks to write expect.yml, create an expect, run /bloup-radius-expect, or
  to formalize a change before an agent implements it.
disable-model-invocation: false
---

# Expect

Write the change **before** it exists. An `expect.yml` is the scope contract an implementer matches and a reviewer diffs against, reviewed by a human before implementation. The format is in [references/format.md](references/format.md).

Do not implement in the same turn. Implementation is `bloup-radius-impl`; drift is `bloup-radius-drift`. A code ticket also needs `expect-tests.yml` from `bloup-test-expect`.

## Process

1. **Resolve the work.** Use the path or item the user named, else infer it from the conversation, branch, or open PR. If ambiguous, list the candidates and ask once. Read the requirement in full, then open the real files it names. Do not invent paths or symbols.
2. **Check for overlap.** Search for other `expect.yml` files. If one already lists a file you would list, say so: those changes should land one after the other.
3. **Split if it does not fit in one head.** Propose a split instead of one expect when there are more than about 8 production files (barrels and tiny tests count less), two separable intents, or a wide mechanical fan-out (expand–contract batches).
4. **Draft the entries.**
   - List every path the implementer should touch, including the test and barrel that exist only because a listed module exists. Skip drive-bys.
   - When several files share one procedure, give that module its own row and price the callers as delegates.
   - Symbols: the names that must change (new helper, caller that drops an inlined block, moved type). `create` is new in this file, `update` is an existing name whose body or role changes, `delete` is removed. Prefer source-of-truth names over barrel lines. Quote selectors that contain `:`.
   - Sizes: estimate the intended edit, close enough that a 2× miss would surprise you. Tests may be larger and looser. Barrels are usually `+` 1 to 3.
5. **Show, then write.** Show the full YAML and call out guesses. Write it when the user approves, or at once when they asked for the file and the path is clear.
6. **Verify it against the tree** from this skill directory:

   ```bash
   node scripts/validate-expect.mjs --expect <path-to-expect.yml>
   ```

   It fails when a listed path should exist and does not, or an `update` symbol is not in that file. Fix any issue before hand-off.
