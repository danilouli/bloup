---
name: bloup-test-expect
description: Draft and review expect-tests.yml before testImpl, defining observable test scenarios and test-file scope without writing tests. Use when a code ticket needs its test contract, when preparing testImpl, or when the user asks for expect-tests.yml.
---

# Test expect

Write the test-scope contract before `testImpl`. This skill creates only `expect-tests.yml`; it does not write test or production code in the same turn.

## Inputs

Read the ticket's `desc.yml`, `requirements.md` when present, and `expect.yml` when present. Read the real public interfaces and existing tests named by those contracts. Do not invent existing paths or symbols.

If `expect.yml` is missing, use `bloup-radius-expect` as well. The two contracts can be reviewed together, but this skill owns only the test contract.

## Contract

Place `expect-tests.yml` beside the ticket's `desc.yml`. It uses the [expect format](../bloup-radius-expect/references/format.md):

```yaml
desc: "Prove concurrent reservations cannot oversell an event."
files:
  packages/core/src/domains/booking/reserveSeat/unit.test.ts:
    desc: "Nominal reservation, sold-out event, closed event, and UTC day boundaries."
    "-": 0
    "+": 90
  packages/libs/booking-store/src/domains/reservations/int.test.ts:
    desc: "Two concurrent last-seat reservations produce one write and one sold-out failure."
    "-": 0
    "+": 120
```

List every test file `testImpl` will change, including integration and E2E additions and existing tests that must be edited: `testImpl` may change no other file.

Each entry names observable scenarios, not only "add tests" or "cover function X." Include the nominal path, meaningful failures, boundaries, and concurrency cases when they belong to the contract. Do not list every possible test or turn the contract into test implementation.

The test contract covers behavior derived from requirements, not implementation branches. Keep it distinct from `expect.yml`: implementation scope says what the code changes; test scope says which observable behaviors must be proven.

## Review and hand-off

Show the full YAML for review unless the user already approved that exact scope. Call out unverified paths and uncertain estimates. Do not start tests until the contract is accepted and `testImpl` begins.

`bloup-test-writing` implements tests from the accepted `expect-tests.yml`. `bloup-radius-drift` later compares the landed tests with it. An explicit later adjustment must preserve the original drift history rather than silently rewriting the contract.
