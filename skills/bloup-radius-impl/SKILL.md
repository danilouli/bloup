---
name: bloup-radius-impl
description: >-
  Implements a change to match an existing expect.yml: listed files, per-file
  desc, +/- estimates, and create/update/delete symbols. Use when the user asks
  to implement an expect, code against expect.yml, or run /bloup-radius-impl.
---

# Impl

The expect is an indicative scope guide ([format](../bloup-radius-expect/references/format.md)). Follow it where it fits, and report a file you had to touch outside it.

If there is no `expect.yml`, proceed from `requirements.md` and say so. `expect-tests.yml` is the `testImpl` contract and is not needed at impl. The tests are either already in the tree (a ticket that used `testImpl`) or written in this stage (an impl-only ticket).

## Process

1. **Resolve the expect.** Use the path the user named, else infer one from the conversation, branch, or open PR. If ambiguous, list the candidates and ask once. Read it in full. If another `expect.yml` lists a file you would touch, say so.
2. **Read the listed files, then code.**

   | Expect says | You do |
   | --- | --- |
   | Listed path | Touch it. New path: create it. Existing path: do what `desc` says. |
   | `create` / `update` / `delete` | Add, change, or remove that name in this file. |
   | `-` / `+` | Stay close enough that a 2× miss would surprise you. |

   Avoid an unlisted path, except a test or barrel that exists only because a listed module exists; report anything else you had to touch. No drive-by lint, renames, or docs. Do not rewrite `expect.yml` unless the user asked to change it. If a listed path or symbol does not exist as the expect assumes, report it and proceed from the requirements.
3. **Check fit.** Run `node ../bloup-radius-drift/scripts/check-expect.mjs --expect <path>`. If you added an unlisted file, missed a size by about 2× and at least 20 lines, or skipped a listed path, fix it or say why. Report in one short note: expect path, files touched, anything that missed. Do not commit unless asked.
