# Package families

What each family is for. [layout.md](layout.md) holds the family table (path, lock, imports) and the cross-cutting rules; this file does not repeat them. Family direction is enforced by `enola/constraints/dependencies.yaml` through the blocking `enola constraints` step. The recipe (`packages/bca-recipes`) and bloup (`packages/bca`) do not carry the family table. The packages a project actually has are listed in its own memory, not here.

## Choosing a family

Ask in order, and stop at the first yes:

1. Does it hold a secret, or cap a critical behavior (money, identity, LLM spend, data writes)? It is a **capability**, or a **connector** if it is only the booted client.
2. Does it do I/O or wrap a heavy technical library, with no domain type? It is a **driver**.
3. Is it an entity, a schema, or a port (a type a usage injects, such as a repository or `Payment`)? It is **core/domain**. A technical contract, a type a driver or connector implements or exposes (an SQL batch, an LLM call), belongs to the **driver** that defines it.
4. Is it a business rule? Pure over domain types: **core/utils**. Takes injected dependencies: **core/usages**.
5. Is it a small generic util or type with no domain meaning? It is **core/extensions**.
6. Does it implement a domain interface without a secret? It is a standard **injectable**.
7. Does it bind usages to their injectables? It is an **operator**.
8. Is it something a user runs or opens? It is an **app**.
9. Is it shared technical or UI code that is not one of the above? It is a **lib**.
10. Does it check the code or the repository? It is a **guard** if a change to it could change what gets accepted or touch secrets, otherwise a **tool**.

## core/domain

- **For:** the vocabulary of the product. Entity schemas (`schema.json`) and their generated types, domain value types, error codes, and the **ports**: the types usages inject, written in domain terms, which injectables and capabilities satisfy.
- **Belongs:** schema atoms, `*.type.ts` and `*.const.ts` file atoms, ports. A port sits in the business domain that uses it (`billing/payment.type.ts`), not in a generic `ports` domain.
- **Does not belong:** any function with logic, any I/O, any import of another workspace except types from `core/extensions`. Technical contracts that usages never see (`Batch`, `Complete`) belong to their driver.
- **Example:** a `User` schema, a `UserRepository` port, a `Payment` port, a `PaymentError` type.
- **Tested by:** typegen staying up to date and the compiler. Mostly no logic, so usually no `int.test.ts`.
- **Neighbours:** every other family reads its types.

## core/extensions

- **For:** the internal standard library. Small generic utils and types with no domain meaning.
- **Belongs:** `Result`, `Maybe`, `sumRecord`, date helpers such as `utcDayOf`.
- **Does not belong:** domain types, I/O, heavy npm packages (those make a driver).
- **Tested by:** unit tests and mutation, like any logic atom.
- **Lock:** an atom reached at runtime by locked code is locked. Change those with a human accept; type-only changes that still compile are free.
- **Neighbours:** imported by everyone; imports nothing.

## core/utils

- **For:** pure business rules over domain types. Given values, they return values: no repository, no clock, no network.
- **Belongs:** eligibility checks, price or score calculations, state transitions that return a new value or a `Result` error.
- **Does not belong:** anything that loads or saves, reads the time, or calls an injectable. That orchestration is a usage.
- **Tested by:** unit tests and mutation per atom, one `int.test.ts` per domain.
- **Neighbours:** imports `core/domain` and `core/extensions`; used by usages, libs, apps, tools.

## core/usages

- **For:** business flows with injected dependencies. A usage takes its injectables as arguments and returns the ready function: `makeUserPay({ payment, userStorage })`.
- **Belongs:** the steps of an action: load, apply rules from `core/utils`, save, call an injected capability.
- **Does not belong:** concrete implementations, HTTP, SQL, provider calls. Those are injected.
- **Tested by:** unit tests with fake injections, and a domain `int.test.ts` over an in-memory injectable.
- **Neighbours:** imports the other three core packages only; bound by operators.

## libs

- **For:** shared technical or UI code that is neither domain nor I/O: UI components, formatting, client-side helpers.
- **Belongs:** Vue or React components (`ui-lib`), pure technical helpers used by several apps.
- **Does not belong:** I/O or heavy technical libraries (driver), secrets (connector, capability), business rules (core).
- **Tested by:** unit tests and mutation per atom.
- **Neighbours:** imports core except usages and other libs; used by apps and tools.

## drivers

- **For:** low-level, I/O-capable technical modules built on heavy libraries: HTTP with retries, an LRU cache, ffmpeg, a database protocol, parsers.
- **Belongs:** generic wrappers configured by arguments (`createLibsqlClient({ url, authToken })`), and the technical contracts injectables and capabilities share, as `*.type.ts` file atoms (`Batch` in the SQL driver, `Complete` in the LLM driver).
- **Does not belong:** a secret, a domain type or port, a business rule. A driver booted with a secret is a connector.
- **Tested by:** unit tests with a stubbed transport.
- **Lock:** locked. Capabilities run drivers, so a driver change can change a critical behavior.
- **Neighbours:** imports `core/extensions` and heavy npm packages; used by connectors, injectables, capabilities, guards.

## connectors

- **For:** drivers booted with their secrets. One connector per external account: `StripeClientMarketplace`, `DbClient`, `DeepseekClient`.
- **Belongs:** lazy boot from the connector's secrets group, a locked error when a secret is missing, the internal secrets loader and runtime lock.
- **Does not belong:** ceilings or business decisions (capability), generic transport (driver).
- **Tested by:** unit tests through the runtime's testing helper (fake secrets, stubbed network).
- **Lock:** locked and secret-bearing. Only capabilities and guards import connectors.
- **Neighbours:** imports drivers, `core/extensions`, other connectors.

## injectables (standard)

- **For:** implementations of domain interfaces that hold no secret and cap nothing critical: a repository over an injected `Batch`, an in-memory store, a prompt builder over an injected `Complete`. Each exported factory names the port it satisfies (`satisfies DecisionRoundRepository`).
- **Belongs:** factories that take their dependencies as arguments and return an object that satisfies a `core/domain` type.
- **Does not belong:** an import of a capability or a connector. Database and LLM access arrive injected.
- **Tested by:** unit tests with fake injections; a domain `int.test.ts` when atoms collaborate.
- **Neighbours:** imports drivers, `core/domain`, `core/extensions`, `core/utils`; bound by operators.

## capabilities (critical injectables)

- **For:** injectables that hold a secret or cap a critical behavior: payment, authentication, LLM calls, database writes.
- **Belongs:** the ceilings (one charge per user and price, read-only SQL, spend limits), the locked errors, and the exported injection, matched to a domain type with `import type` and `satisfies`.
- **Does not belong:** generic transport (driver), secret reading (connector), product flows (usage).
- **Tested by:** unit tests through the connectors' testing helper; never against a real provider.
- **Lock:** locked. Changes are proposed with `CAPABILITIES_DEMANDS.md` and need a human accept.
- **Neighbours:** imports connectors, drivers, other capabilities, types from `core/domain`; bound by operators.

## operators

- **For:** the only place usages meet their injectables. An operator exports usages already bound, ready to call: `makeUserPay` bound to `StripePayment` and `PgUserStorage` becomes `userPay`.
- **Belongs:** wiring: which repository, which capability, which clock, for production and for tests.
- **Does not belong:** rules or flows (core), HTTP (app).
- **Tested by:** the apps' tests and e2e scenarios that run through it.
- **Neighbours:** imports all of core, injectables, capabilities; used by apps.

## apps

- **For:** what a user runs or opens: the API, the web app, a desktop shell.
- **Belongs:** a wiring-only entry (`src/main.ts`, complexity 1), HTTP or UI atoms under `src/domains/`, framework folders the root scope declares (Nuxt `packages/apps/web/app/pages`).
- **Does not belong:** business rules, repository construction, capability calls. Those come bound from an operator.
- **Tested by:** unit tests for HTTP and UI atoms, and the e2e scenarios.
- **Neighbours:** imports libs, operators, core except usages. Apps never import each other.

## tools

- **For:** helpers for developers and agents that do not decide what gets accepted: the type generator, the e2e suite, local dev scripts.
- **Belongs:** anything whose change could not loosen a check or touch a secret.
- **Does not belong:** a check that decides what gets accepted, the validation entry, the auto-merge gate, the secrets writer. Those are guards.
- **Tested by:** unit tests where there is logic.
- **Neighbours:** imports core except usages, libs, other tools, guards. Nothing in the product imports tools.

## guards

- **For:** the workflow guards that stayed in this repository: test-first, the test lock, backlog, whitelist, capability demands, auto-merge, timeouts, reachable changes, the kept injection checks, mutation proof, and the validation entry. Family direction, closure, and connector imports are Enola's. The presets and the structure and quality guards are retired; the owner of each rule is in [checks.md](../../bloup-validation/references/checks.md). `<project>-*` packages hold a project's own checks, registered in `guards.project` and run after the architecture's.
- **Belongs:** those workflow checks, the gate, the secrets writer. The core and the recipe are apex packages, not guards.
- **Does not belong:** helpers that cannot change what gets accepted (tool).
- **Tested by:** unit and integration tests per check; a guard change is reviewed by a human.
- **Lock:** locked. Guards follow the closure rule and never import tools.
- **Neighbours:** imports other guards, drivers, connectors, `core/extensions`, and types from anything. Nothing in the product imports guards.
