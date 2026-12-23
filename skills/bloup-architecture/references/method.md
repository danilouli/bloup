# Why the architecture is shaped this way

The family table and the check owners live in [layout.md](layout.md) and [checks.md](../../bloup-validation/references/checks.md). Those win if they differ. The structure grammar is retired. This file is the reasoning behind the layout.

> What matters is not only how the code is cut, but how the pieces depend on each other, and how far a change spreads.

## Locked versus open code

**Locked** code is anything a change to which could move a ceiling, touch a secret, or let an agent rewrite the rules it is judged by. Drivers, connectors, capabilities, and guards are locked by path. Every change needs a human accept; no auto-merge.

**Open** code can auto-merge when the checks are green. Libs, injectables, operators, apps, tools, and most of core are open.

**Reachable** is the middle: `core/extensions` is open until locked code runs an atom of it. Then that atom is locked for value changes. Type-only edits that still compile stay free, so locked code can share types without turning every type tweak into a review.

**Closure** keeps the lock honest: locked code must not call open code at runtime. Otherwise an agent edits an open util a capability imports and moves a ceiling without touching a locked path.

## Steering versus proving

Guardrails **steer** agents: Enola constraints refuse a bad import, quality limits refuse a dense function, and protected paths force a human on a dangerous diff. The presets are retired. Green means no rule was bypassed and no limit was exceeded.

They do **not** prove intent. Intent is judged by people (review, expect drift, learnings), and people make mistakes too. Tests and mutation prove sensitivity to faults in the code under test; they still do not prove the feature matches the product goal.

Kinds of guardrail (locked path, add-only, exception, reachable) and where they run are in [checks.md](../../bloup-validation/references/checks.md#guardrails).

## Core

Core holds what the product does, split so each part has one job:

- **domain** — schemas and the types generated from them
- **extensions** — the internal standard library (small utils and types). Reachable when locked code uses it
- **utils** — pure functions and utility types that depend on the domain
- **usages** — business rules with dependency injection: they take injectables as arguments

Core does not hold an LLM client, a database connection, HTTP, or UI. Changing a provider should not rewrite the domain. Core functions stay pure; side effects live in modules that exist for them.

## Critical injectables

An injectable implements a type from `core/domain`. Most injectables are **standard**: no secret, no critical ceiling, auto-merge when green.

A **capability** is a critical injectable: it holds a secret or caps a critical behavior (payment, auth, LLM, database). Every change is human-reviewed. Capabilities import connectors and drivers; they match a domain type with `import type` and `satisfies`. Product code receives the capability function by injection through an operator, or calls the public barrel when that is the accepted surface — it never imports a connector.

## Connectors versus drivers

**Drivers** are technical libraries: HTTP, cache, retries, parsers, third-party wrappers. They can do I/O. They never hold a secret.

**Connectors** are drivers **booted with their secrets**: a Stripe client for one marketplace, a database client with its URL and token, a DeepSeek client with its key. The secrets loader lives with the connectors. Only capabilities and guards import connectors. Apps start with the boot preload so secrets are never in the machine environment.

This split keeps secret-bearing clients out of open injectables and out of product apps.

## Operators and apps

An **operator** binds a usage to its injectables (including capabilities) and exports a ready-to-call function. An **app** is client-facing: web, API, desktop shell. Apps import libs, operators, and core (except usages). They never import each other. Tools and guards stay out of the product import graph so helper and check code cannot leak into runtime.

## Atoms and contracts

An atom is one unit with one responsibility. Atoms make dependencies visible; they are not a reason to create files for their own sake. A function states what it takes and returns. JSON Schema draft-07 is the source of truth for main entities. File atoms hold types and constants that have no logic to test or mutate.

## Proving the code works

- Tests are written from the specification, before the implementation, by a different agent when the lump uses expects.
- Mutation testing inserts small faults and checks that the tests fail.
- Integration tests cross real interfaces. Scopes, Enola constraints, and the workflow guards enforce boundaries and dependency direction.
- A pure move (rename with identical content, or import-specifier-only edits) keeps its mutation proof so migration does not re-prove unchanged logic.

Each convention that matters becomes a check, so agents follow it without being told.

## Principles

1. A good split is one whose dependencies are visible.
2. The domain is independent of the technique. Core defines what the product does; drivers and connectors implement the technique; injectables and capabilities match domain types; operators and apps assemble and run.
3. Quality is shown. Passing tests are not enough; mutation and architecture checks run too.
4. Locked code stays closed. Open code stays free to merge when green.

> Each piece is understandable, each dependency is controlled, each change stays as local as it can, and each behavior can be checked.
