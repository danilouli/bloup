---
name: bloup-architecture
description: Places code in the Bloup atomic architecture, including package families, atoms, and dependency direction. Use when adding, moving, or reviewing code, creating a package, or deciding where a function, component, type, or test belongs.
---

# Bloup architecture

Where code goes is by **package family**. [references/families.md](references/families.md) describes each family: what it is for, what belongs and what does not, an example, how it is tested, and its neighbours. [references/layout.md](references/layout.md) is the family table, the closure / reachable / connector rules, and the atom and domain structure. [references/method.md](references/method.md) explains why. [../bloup-validation/references/checks.md](../bloup-validation/references/checks.md) names one owner for every checked rule. Layout and checks win over method.

## Core and recipes

The Bloup engine and recipes are installed as npm packages under `@bloupdev/*`. They do not follow the family table, and none of them carries it.

| Layer | Package | Knows |
| --- | --- | --- |
| Core | `@bloupdev/core` | Atoms, scopes, traits, the scan, and the runner. `bloup check` is `traits`, `scopes`, or `all`. |
| Recipes | `@bloupdev/ts-recommended`, `@bloupdev/vue`, `@bloupdev/ts-fullstack-webapp`, `@bloupdev/ts-fullstack-webapp-nuxt` | Shape traits, bonds, quality, integration, mutation, and ESLint presets (`@bloupdev/ts-recommended/eslint`, `@bloupdev/ts-fullstack-webapp/eslint`). |
| Merge gate | `@bloupdev/merge-gate` | Trait-driven auto-merge (`critical` trait), language-agnostic package policy, PR stage checks, and test-first / test-lock verification. |

The application wires them: `.bloup/traits` and the root `bloup.scope.ts`. Family direction is Enola's, in `enola/constraints/dependencies.yaml`.

`atom-shapes.json`, the structure grammar, and the presets are retired. Do not re-add them.

## Where code goes

| Need | Family |
| --- | --- |
| Schemas and generated entity types | `packages/core/domain` |
| Shared small utils and types (Maybe, …) | `packages/core/extensions` |
| Pure helpers that depend on the domain | `packages/core/utils` |
| Business rules with injected dependencies | `packages/core/usages` |
| UI or technical library, no secret | `packages/libs/*` |
| Technical I/O helper, no secret | `packages/drivers/*` |
| Client booted with a secret | `packages/connectors/*` |
| Domain-typed adapter, no secret / ceiling | `packages/injectables/*` |
| Secret or critical ceiling (payment, auth, LLM, DB) | `packages/capabilities/*` |
| Usage bound to its injectables | `packages/operators/*` |
| Runnable web / API / shell | `packages/apps/*` |
| Typegen, e2e, helper scripts | `packages/tools/*` |
| Workflow guards: validate, mutation, auto-merge | `packages/guards/*` |

Import through public barrels only. Do not import another atom's `internal/`. Locked families and the three cross-cutting rules (closure, reachable, connector) are in [layout.md](references/layout.md). Secrets and capability proposals are in `bloup-capabilities`.

## Atom

An atom is one unit with one responsibility. The recipe's shape traits (`function`, `vue-component`, `schema`, `types`, `constants`) and the `domain` trait say what holds. The root scope's `strictSourceFiles` check refuses a source file that is not an atom, not inside one, and not a declared entry or framework file. `bloup check` runs that. Details are in [layout.md](references/layout.md).

## Language

TypeScript. Packages follow `whitelist.json`: stable, first published at least `minAgeDays` ago, never in `blacklist`, and secret-bearing SDKs only inside connectors / capabilities as the policy allows.
