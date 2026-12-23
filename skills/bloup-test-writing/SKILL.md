---
name: bloup-test-writing
description: Write behavior-driven tests from an existing expect-tests.yml during testImpl. Use after bloup-test-expect has prepared the test contract, when tests need stronger failure, boundary, concurrency, or mutation coverage without tautologies.
---

# Test writing

Write tests from the ticket contract before the production implementation, in a context separate from it. This skill does not create `expect-tests.yml` and does not write production code.

## Inputs

Read the ticket's `desc.yml`, `requirements.md`, `expect.yml`, and `expect-tests.yml`, then the real interfaces and tests they name. If an expect is missing, stop and send the user to `bloup-radius-expect` or `bloup-test-expect`. Do not rewrite `expect-tests.yml` to fit the tests; a mismatch is an explicit adjustment.

## Write tests from behavior

- Follow the scenarios and files in `expect-tests.yml`. Write `test()`; every skip form is refused.
- Use concrete inputs and expected outputs from the requirements and domain rules. Never derive an expectation by calling the code under test or copying its algorithm.
- Assert public behavior through the atom or domain barrel, one observable behavior per case, with the reason for failure in the test name.
- Cover nominal behavior, failures, and boundaries, plus concurrency, ordering, idempotence, and time zones when the contract asks.
- Mock only external technical boundaries. Never mock the unit under test or let a mock define the behavior.
- Prefer explicit expected values over snapshots, existence checks, call checks, or "does not throw".
- No test that passes without the intended behavior, mirrors the implementation, or restates TypeScript types.

## Prove the tests are useful

Before implementation, run the new tests and confirm each fails for the missing behavior, not a broken fixture. When pre-existing behavior makes one pass, prove its value with a focused adversarial implementation.

After implementation, mutation testing follows `bloup-validation`: strengthen the behavioral assertion a mutant survived, within `mutation.maxRepairsPerSurvivor` retries. `impl` may strengthen a test; it never deletes one or loosens one to match the implementation.
